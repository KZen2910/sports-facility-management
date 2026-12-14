import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { captureLogs, type LogCapture } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { getMemoryTransport, setTransportForTest } from "../notifications/dispatcher";
import { cleanupTestUsers, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { outbox, resetMail } from "../../../test/emailFixtures";
import {
  NEW_PASSWORD,
  activeCodeRows,
  ageCodes,
  codeRows,
  codeSentTo,
  mkAccount,
  plantCode,
  postForgot,
  postReset,
  requestCodeAndWait,
  resetBody,
} from "../../../test/passwordResetFixtures";
import { hashCode } from "./passwordReset.code";
import {
  MAX_PENDING_RESET_JOBS,
  drainPasswordResetJobs,
  scheduleCodeRequest,
} from "./passwordReset.jobs";
import { createAuthRouter } from "./auth.routes";

// forgot-password-otp BE-7: POST /api/auth/forgot-password (TC-984..TC-1000, TC-1034). Cần MySQL test;
// MemoryTransport thay SMTP. Mốc thời gian chỉnh trong DB (UTC_TIMESTAMP) nên không giả Date.

let logs: LogCapture;
const demoBefore = [...env.DEMO_READONLY_EMAILS];

beforeAll(async () => {
  await ensureTestDatabase();
  logs = captureLogs();
});

beforeEach(async () => {
  await resetMail();
  env.DEMO_READONLY_EMAILS = [...demoBefore];
});

afterEach(() => {
  vi.restoreAllMocks();
  env.DEMO_READONLY_EMAILS = [...demoBefore];
});

afterAll(async () => {
  logs.stop();
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("gửi mã – tài khoản hợp lệ", () => {
  it("TC-984, TC-985, TC-1000: 202 + no-store; 1 dòng mã (băm 64 hex, +10 phút); thư tới địa chỉ ĐÃ LƯU, mã khớp băm", async () => {
    const user = await mkAccount();
    const res = await requestCodeAndWait(` ${user.email.toUpperCase()} `);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { accepted: true } });
    expect(res.get("Cache-Control")).toBe("no-store");

    const rows = await codeRows(user.id);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.failedAttempts).toBe(0);
    expect(row?.usedAt).toBeNull();
    expect(row?.revokedAt).toBeNull();
    expect((row?.expiresAt.getTime() ?? 0) - (row?.createdAt.getTime() ?? 0)).toBe(10 * 60_000);

    // Thư tới đúng địa chỉ lưu trong DB (không lấy chuỗi thô từ body)
    expect(outbox()).toHaveLength(1);
    expect(outbox().map((m) => m.to)).toEqual([user.email]);
    const code = codeSentTo(user.email);
    expect(code).toMatch(/^\d{6}$/);
    expect(hashCode(user.id, code ?? "")).toBe(row?.codeHash);
  });

  it("TC-1034: DB không có mã rõ; băm ≠ mã; response không chứa mã", async () => {
    const user = await mkAccount();
    const res = await requestCodeAndWait(user.email);
    const code = codeSentTo(user.email) ?? "";
    const raw = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM password_reset_codes WHERE user_id = ${user.id}`;
    expect(raw).toHaveLength(1);
    for (const value of Object.values(raw[0] ?? {})) {
      if (typeof value === "string" && value.length === 64) continue; // code_hash
      expect(String(value)).not.toBe(code);
    }
    expect(String(raw[0]?.["code_hash"])).not.toContain(code);
    expect(JSON.stringify(res.body)).not.toContain(code);
    expect(res.text).not.toContain(code);
  });

  it("TC-986: gửi lại sau 61 giây → tạo mã mới, mã cũ KHÔNG bị huỷ và vẫn đặt lại được (không khoá khôi phục)", async () => {
    const user = await mkAccount();
    await requestCodeAndWait(user.email);
    const first = codeSentTo(user.email) ?? "";
    await ageCodes(user.id, 61);
    outbox().length = 0;
    await requestCodeAndWait(user.email);
    const rows = await codeRows(user.id);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.revokedAt === null)).toBe(true);
    expect(await activeCodeRows(user.id)).toHaveLength(2);
    const second = codeSentTo(user.email) ?? "";
    expect(hashCode(user.id, second)).toBe(rows[1]?.codeHash);
    expect(hashCode(user.id, first)).toBe(rows[0]?.codeHash);
    // Mã cũ vẫn dùng được
    expect((await postReset(resetBody(user.email, first))).status).toBe(204);
  });

  it("TC-993: trong 60 giây không có mã mới và mã cũ vẫn đặt lại được; sau 61 giây tạo mã mới", async () => {
    const a = await mkAccount();
    await requestCodeAndWait(a.email);
    const code = codeSentTo(a.email) ?? "";
    await ageCodes(a.id, 59);
    outbox().length = 0;
    const again = await requestCodeAndWait(a.email);
    expect(again.status).toBe(202);
    expect(await codeRows(a.id)).toHaveLength(1);
    expect(outbox()).toHaveLength(0);
    expect((await postReset(resetBody(a.email, code))).status).toBe(204);

    const b = await mkAccount();
    await requestCodeAndWait(b.email);
    await ageCodes(b.id, 61);
    await requestCodeAndWait(b.email);
    expect(await codeRows(b.id)).toHaveLength(2);
  });

  it("TC-994: giới hạn 5 mã / 1 giờ, cửa sổ trượt (mốc 59 và 61 phút)", async () => {
    // (a) 4 mã trong 1 giờ qua → mã thứ 5 được tạo
    const a = await mkAccount();
    for (let i = 0; i < 4; i++)
      await plantCode(a.id, "111111", { agoSeconds: 600 + i, revoked: true });
    await requestCodeAndWait(a.email);
    expect(await codeRows(a.id)).toHaveLength(5);

    // (b) 5 mã trong 59 phút → mã thứ 6 không tạo; mã gần nhất còn hạn vẫn dùng được
    const b = await mkAccount();
    await plantCode(b.id, "222222", { agoSeconds: 59 * 60, revoked: true });
    for (let i = 0; i < 3; i++)
      await plantCode(b.id, "222222", { agoSeconds: 1_000 + i, revoked: true });
    await plantCode(b.id, "333333", { agoSeconds: 120 });
    outbox().length = 0;
    const sixth = await requestCodeAndWait(b.email);
    expect(sixth.status).toBe(202);
    expect(await codeRows(b.id)).toHaveLength(5);
    expect(outbox().filter((m) => m.to === b.email)).toHaveLength(0);
    expect((await postReset(resetBody(b.email, "333333"))).status).toBe(204);

    // (c) 5 mã nhưng mã cũ nhất 61 phút trước → trong cửa sổ chỉ còn 4 → tạo được
    const c = await mkAccount();
    await plantCode(c.id, "444444", { agoSeconds: 61 * 60, revoked: true });
    for (let i = 0; i < 4; i++)
      await plantCode(c.id, "555555", { agoSeconds: 1_000 + i, revoked: true });
    await requestCodeAndWait(c.email);
    expect(await codeRows(c.id)).toHaveLength(6);
  });
});

describe("không khoá khôi phục tài khoản (QD-1)", () => {
  it("TC-1105: kẻ xấu gửi mã 4 lần, mã của nạn nhân vẫn dùng được; đủ 5 mã / giờ thì dừng, mã cũ nhất ra khỏi cửa sổ thì tạo lại được", async () => {
    const victim = await mkAccount();
    await requestCodeAndWait(victim.email);
    const real = codeSentTo(victim.email) ?? "";
    for (let i = 0; i < 4; i++) {
      await ageCodes(victim.id, 61);
      await postForgot({ email: victim.email });
      await drainPasswordResetJobs();
    }
    expect(await codeRows(victim.id)).toHaveLength(5);
    expect((await activeCodeRows(victim.id)).length).toBe(5);
    // Đủ 5 mã trong 1 giờ: không tạo thêm, response chung
    await ageCodes(victim.id, 61);
    outbox().length = 0;
    const sixth = await requestCodeAndWait(victim.email);
    expect(sixth.status).toBe(202);
    expect(await codeRows(victim.id)).toHaveLength(5);
    expect(outbox()).toHaveLength(0);
    // Mã đầu tiên của nạn nhân vẫn còn hiệu lực và đặt lại được
    expect((await postReset(resetBody(victim.email, real))).status).toBe(204);

    // Mã cũ nhất ra khỏi cửa sổ 1 giờ → tạo được mã mới
    const other = await mkAccount();
    await plantCode(other.id, "111111", { agoSeconds: 61 * 60, revoked: true });
    for (let i = 0; i < 4; i++)
      await plantCode(other.id, "222222", { agoSeconds: 700 + i, revoked: true });
    await requestCodeAndWait(other.email);
    expect(await codeRows(other.id)).toHaveLength(6);
  });
});

describe("gửi mã – 6 trường hợp trả giống hệt (BR-05, BR-01)", () => {
  const comparable = (res: request.Response) => {
    const headers = Object.fromEntries(
      Object.entries(res.headers).filter(
        ([name]) => !["date", "etag"].includes(name) && !name.startsWith("ratelimit"),
      ),
    );
    return { status: res.status, body: res.body as unknown, headers };
  };

  const world = async () => {
    const unknownEmail = uniqueEmail("chua-dang-ky");
    const inactive = await mkAccount({ isActive: false });
    const demo = await mkAccount();
    const cooldown = await mkAccount();
    await plantCode(cooldown.id, "123123", { agoSeconds: 10 });
    const daily = await mkAccount();
    for (let i = 0; i < 5; i++)
      await plantCode(daily.id, "123123", { agoSeconds: 600 + i, revoked: i < 4 });
    const valid = await mkAccount();
    env.DEMO_READONLY_EMAILS = [...demoBefore, demo.email];
    return [
      { name: "chưa đăng ký", email: unknownEmail, creates: false, userId: null as number | null },
      { name: "ngừng hoạt động", email: inactive.email, creates: false, userId: inactive.id },
      { name: "demo", email: demo.email, creates: false, userId: demo.id },
      { name: "trong 60 giây", email: cooldown.email, creates: false, userId: cooldown.id },
      { name: "đã 5 mã / 1 giờ", email: daily.email, creates: false, userId: daily.id },
      { name: "hợp lệ", email: valid.email, creates: true, userId: valid.id },
    ];
  };

  it("TC-989, TC-990: cùng status, body, header; chỉ trường hợp hợp lệ tạo mã và gửi thư", async () => {
    const cases = await world();
    const before = new Map<number, number>();
    for (const c of cases) if (c.userId) before.set(c.userId, (await codeRows(c.userId)).length);

    const responses: Array<ReturnType<typeof comparable>> = [];
    for (const c of cases) responses.push(comparable(await postForgot({ email: c.email })));
    await drainPasswordResetJobs();

    const [first, ...rest] = responses;
    expect(first?.status).toBe(202);
    for (const r of rest) expect(r).toEqual(first);
    expect(JSON.stringify(responses)).not.toContain("DEMO_ACCOUNT_READONLY");

    for (const c of cases) {
      if (!c.userId) continue;
      const delta = (await codeRows(c.userId)).length - (before.get(c.userId) ?? 0);
      expect(delta, c.name).toBe(c.creates ? 1 : 0);
    }
    const mailed = outbox().map((m) => m.to);
    expect(mailed).toEqual(cases.filter((c) => c.creates).map((c) => c.email));
  });
});

describe("gửi mã – nền, hàng đợi, lỗi", () => {
  it("TC-987: không chờ SMTP – response về khi transport còn đang chặn; thư tới sau khi thả", async () => {
    const user = await mkAccount();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Nếu API chờ SMTP thì response không bao giờ về (gate chỉ mở sau response) → test quá giờ
    getMemoryTransport().behavior = () => gate;
    const res = await postForgot({ email: user.email });
    expect(res.status).toBe(202);
    release();
    await drainPasswordResetJobs();
    expect(outbox().map((m) => m.to)).toEqual([user.email]);
  });

  it("TC-988: 202 được gửi TRƯỚC mọi truy vấn phụ thuộc tài khoản (kiểm cấu trúc)", async () => {
    const user = await mkAccount();
    let responseEndedAtFirstQuery: boolean | undefined;
    let currentRes: express.Response | undefined;
    const find = prisma.user.findUnique.bind(prisma.user);
    vi.spyOn(prisma.user, "findUnique").mockImplementation(((args: never) => {
      responseEndedAtFirstQuery ??= currentRes?.writableEnded;
      return find(args);
    }) as never);

    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use((_req, res, next) => {
      currentRes = res;
      next();
    });
    a.use("/api/auth", createAuthRouter());
    a.use(errorHandler);
    const res = await request(a).post("/api/auth/forgot-password").send({ email: user.email });
    await drainPasswordResetJobs();
    expect(res.status).toBe(202);
    expect(responseEndedAtFirstQuery).toBe(true);
  });

  it("TC-997: email tắt (không SMTP) – vẫn 202, có mã, log passwordReset.request created", async () => {
    const user = await mkAccount();
    setTransportForTest(null);
    const before = logs.entries().length;
    const res = await requestCodeAndWait(user.email);
    expect(res.status).toBe(202);
    expect(await codeRows(user.id)).toHaveLength(1);
    const entry = logs
      .entries()
      .slice(before)
      .find((e) => (e as Record<string, unknown>)["event"] === "passwordReset.request");
    expect(entry).toMatchObject({
      event: "passwordReset.request",
      result: "created",
      userId: user.id,
    });
  });

  it("TC-998: đủ 100 việc nền đang chạy → việc thứ 101 bị bỏ, vẫn 202, log queue_full, không mã mới", async () => {
    const user = await mkAccount();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(prisma.user, "findUnique").mockImplementation((() => gate.then(() => null)) as never);
    for (let i = 0; i < MAX_PENDING_RESET_JOBS; i++)
      scheduleCodeRequest(`khong-co-${i}@test.local`);

    const before = logs.entries().length;
    const res = await postForgot({ email: user.email });
    expect(res.status).toBe(202);
    const skipped = logs
      .entries()
      .slice(before)
      .find((e) => (e as Record<string, unknown>)["reason"] === "queue_full");
    expect(skipped).toBeDefined();
    release();
    vi.restoreAllMocks();
    await drainPasswordResetJobs();
    expect(await codeRows(user.id)).toHaveLength(0);
    expect(outbox()).toHaveLength(0);
  });

  it("TC-999: lỗi DB trong việc nền → client đã nhận 202, không crash, log causeName không email / mã", async () => {
    const user = await mkAccount();
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error(`boom ${user.email} 123456`));
    const before = logs.lines.length;
    const res = await postForgot({ email: user.email });
    expect(res.status).toBe(202);
    await drainPasswordResetJobs();
    const written = logs.lines.slice(before).join("\n");
    expect(written).toContain("passwordReset.request");
    expect(written).toContain('"causeName":"Error"');
    expect(written).not.toContain(user.email);
    expect(written).not.toContain("123456");
    expect(await codeRows(user.id)).toHaveLength(0);
  });
});

describe("đặt lại sau gửi mã – khớp băm", () => {
  it("mã trong thư dùng được với reset-password (xuyên suốt hai route)", async () => {
    const user = await mkAccount();
    await requestCodeAndWait(user.email);
    const code = codeSentTo(user.email) ?? "";
    const res = await postReset(resetBody(user.email, code, NEW_PASSWORD));
    expect(res.status).toBe(204);
  });
});

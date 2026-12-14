import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { Prisma } from "../../generated/prisma/client";
import { SessionRevokeReason } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { errorHandler } from "../../middlewares/errorHandler";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { outbox, resetMail } from "../../../test/emailFixtures";
import { insertToken } from "../../../test/mcpFixtures";
import { clearsCookie, sessionCookieOf } from "../../../test/meFixtures";
import {
  NEW_PASSWORD,
  OLD_PASSWORD,
  ageCodes,
  codeRows,
  codeSentTo,
  loginAs,
  mkAccount,
  plantCode,
  postReset,
  requestCodeAndWait,
  resetBody,
} from "../../../test/passwordResetFixtures";
import { drainPasswordResetJobs } from "./passwordReset.jobs";
import { createLoginEmailLimiter } from "./auth.rateLimit";
import { createAuthRouter } from "./auth.routes";
import * as codeModule from "./passwordReset.code";
import * as sessionsModule from "../../lib/sessions/sessions";

// forgot-password-otp BE-8: POST /api/auth/reset-password (TC-1001..TC-1028, TC-1035). Cần MySQL test.
// Mã OTP do test chọn và chèn thẳng vào DB (plantCode); mốc thời gian chỉnh trong DB.

vi.mock("./passwordReset.code", async (importOriginal) => {
  const real = await importOriginal<typeof import("./passwordReset.code")>();
  return { ...real, dummyVerify: vi.fn(real.dummyVerify), hashCode: vi.fn(real.hashCode) };
});
// Đếm timingSafeEqual (TC-1107); vẫn gọi hàm thật
const safeEqual = vi.hoisted(() => ({ calls: 0 }));
vi.mock("node:crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:crypto")>();
  return {
    ...real,
    timingSafeEqual: (a: Uint8Array, b: Uint8Array) => {
      safeEqual.calls++;
      return real.timingSafeEqual(a, b);
    },
  };
});
vi.mock("../../lib/sessions/sessions", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/sessions/sessions")>();
  return { ...real, revokeUserSessions: vi.fn(real.revokeUserSessions) };
});

const CODE = "482913";
const WRONG = "100000";
const INVALID = {
  error: {
    code: "INVALID_RESET_CODE",
    message:
      "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới",
  },
};

const demoBefore = [...env.DEMO_READONLY_EMAILS];
const secretBefore = env.PASSWORD_RESET_SECRET;

// Tài khoản + một mã đang hiệu lực
const withCode = async (code = CODE, opts: Parameters<typeof mkAccount>[0] = {}) => {
  const user = await mkAccount(opts);
  const codeId = await plantCode(user.id, code);
  return { user, codeId };
};

const userRow = (id: number) => prisma.user.findUniqueOrThrow({ where: { id } });
const codeRow = (id: number) => prisma.passwordResetCode.findUniqueOrThrow({ where: { id } });
const me = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);
const wrongTimes = async (email: string, n: number) => {
  for (let i = 0; i < n; i++) {
    const res = await postReset(resetBody(email, WRONG));
    expect(res.status).toBe(400);
  }
};

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetMail();
  vi.mocked(codeModule.dummyVerify).mockClear();
  vi.mocked(codeModule.hashCode).mockClear();
  safeEqual.calls = 0;
  vi.mocked(sessionsModule.revokeUserSessions).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  env.DEMO_READONLY_EMAILS = [...demoBefore];
  env.PASSWORD_RESET_SECRET = secretBefore;
});

afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("đặt lại thành công", () => {
  it("TC-1001, TC-1002, TC-1019: 204, xoá cookie, không cấp cookie mới; mật khẩu mới dùng được, cũ bị 401; mã đã dùng", async () => {
    const { user, codeId } = await withCode();
    const res = await postReset(resetBody(user.email, CODE));
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(clearsCookie(res)).toBe(true);
    expect(sessionCookieOf(res)).toBeUndefined();

    const row = await userRow(user.id);
    expect(row.passwordHash).not.toBe(user.passwordHash);
    expect(row.passwordHash).not.toContain(NEW_PASSWORD);
    expect(await bcrypt.compare(NEW_PASSWORD, row.passwordHash)).toBe(true);
    expect((await codeRow(codeId)).usedAt).not.toBeNull();

    expect((await loginAs(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await loginAs(user.email, OLD_PASSWORD)).status).toBe(401);

    // TC-1019: dùng lại chính mã đó
    const again = await postReset(resetBody(user.email, CODE));
    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID);
  });

  it("TC-1003: mã '012345' gửi dạng '012345', '012 345', '012-345' đều thành công (giữ số 0 đầu)", async () => {
    for (const sent of ["012345", "012 345", "012-345"]) {
      const { user } = await withCode("012345");
      const res = await postReset({ ...resetBody(user.email, sent) });
      expect(res.status, sent).toBe(204);
    }
  });

  it("TC-1004, TC-1017: mật khẩu mới trùng mật khẩu cũ → 204; đúng 8 và 64 ký tự → 204", async () => {
    for (const pw of [OLD_PASSWORD, "abcdefg1", `${"a".repeat(63)}1`]) {
      const { user } = await withCode();
      const res = await postReset(resetBody(user.email, CODE, pw));
      expect(res.status, pw.length.toString()).toBe(204);
      expect((await loginAs(user.email, pw)).status).toBe(200);
    }
  });

  it("TC-1005: 3 phiên cũ → 401, 2 token MCP bị thu hồi, token_version +1, lý do PASSWORD_CHANGED, đóng SSE", async () => {
    const { user } = await withCode();
    const cookies: string[] = [];
    for (let i = 0; i < 3; i++) {
      const login = await loginAs(user.email, OLD_PASSWORD);
      cookies.push(sessionCookieOf(login) ?? "");
    }
    for (const cookie of cookies) expect((await me(cookie)).status).toBe(200);
    await insertToken(user.id);
    await insertToken(user.id);
    const closeSpy = vi.spyOn(hub, "closeUserSessions");

    const res = await postReset(resetBody(user.email, CODE));
    expect(res.status).toBe(204);

    for (const cookie of cookies) expect((await me(cookie)).status).toBe(401);
    const tokens = await prisma.mcpToken.findMany({ where: { userId: user.id } });
    expect(tokens).toHaveLength(2);
    expect(tokens.every((t) => t.revokedAt !== null)).toBe(true);
    expect((await userRow(user.id)).tokenVersion).toBe(user.tokenVersion + 1);
    const sessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(3);
    expect(sessions.every((s) => s.revokedAt !== null)).toBe(true);
    expect(sessions.every((s) => s.revokeReason === SessionRevokeReason.PASSWORD_CHANGED)).toBe(
      true,
    );
    expect(closeSpy).toHaveBeenCalledExactlyOnceWith(user.id);
  });

  it("TC-1006: đang đăng nhập vẫn đặt lại được, chính cookie đó sau đó bị 401", async () => {
    const { user } = await withCode();
    const cookie = sessionCookieOf(await loginAs(user.email, OLD_PASSWORD)) ?? "";
    expect((await me(cookie)).status).toBe(200);
    const res = await postReset(resetBody(user.email, CODE), cookie);
    expect(res.status).toBe(204);
    expect(clearsCookie(res)).toBe(true);
    expect((await me(cookie)).status).toBe(401);
  });

  it("TC-1007: gửi thư 'Mật khẩu của bạn đã được thay đổi' tới địa chỉ tài khoản sau commit", async () => {
    const { user } = await withCode();
    await postReset(resetBody(user.email, CODE));
    await drainPasswordResetJobs();
    const mails = outbox().filter((m) => m.to === user.email);
    expect(mails.map((m) => m.subject)).toEqual(["Mật khẩu của bạn đã được thay đổi"]);
    expect(mails[0]?.text).not.toContain(NEW_PASSWORD);
    expect(mails[0]?.text).not.toContain(CODE);
  });

  it("TC-1008: không xoá bộ đếm đăng nhập sai (limiter theo email vẫn chặn sau khi đặt lại)", async () => {
    const limited = express();
    limited.use(express.json());
    limited.use(cookieParser());
    limited.use("/api/auth", createAuthRouter({ loginEmailLimiter: createLoginEmailLimiter(2) }));
    limited.use(errorHandler);
    const { user } = await withCode();
    const login = (password: string) =>
      request(limited).post("/api/auth/login").send({ email: user.email, password });
    expect((await login("SaiMatkhau1")).status).toBe(401);
    expect((await login("SaiMatkhau2")).status).toBe(401);
    const reset = await request(limited)
      .post("/api/auth/reset-password")
      .send(resetBody(user.email, CODE));
    expect(reset.status).toBe(204);
    expect((await login(NEW_PASSWORD)).status).toBe(429);
  });
});

describe("đặt lại thất bại – một lỗi chung (BR-05b)", () => {
  it("TC-1010: mã sai → 400 INVALID_RESET_CODE, mật khẩu không đổi, failed_attempts = 1, không lộ số lần còn lại", async () => {
    const { user, codeId } = await withCode();
    const res = await postReset(resetBody(user.email, WRONG));
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID);
    expect((await userRow(user.id)).passwordHash).toBe(user.passwordHash);
    expect((await codeRow(codeId)).failedAttempts).toBe(1);
  });

  it("TC-1011, TC-1022: 8 lý do thất bại cho cùng status, code, message, cấu trúc body (kể cả demo → không 403)", async () => {
    const results: Array<{ name: string; res: request.Response }> = [];
    const run = async (name: string, email: string, code: string) =>
      results.push({ name, res: await postReset(resetBody(email, code)) });

    const wrong = await withCode();
    await run("mã sai", wrong.user.email, WRONG);

    const expired = await mkAccount();
    await plantCode(expired.id, CODE, { expiresInSeconds: -5 });
    await run("quá 10 phút", expired.email, CODE);

    const used = await mkAccount();
    await plantCode(used.id, CODE, { used: true });
    await run("đã dùng", used.email, CODE);

    const replaced = await mkAccount();
    await plantCode(replaced.id, CODE, { revoked: true });
    await plantCode(replaced.id, "777777");
    await run("bị thay bằng mã mới", replaced.email, CODE);

    const lockedOut = await mkAccount();
    await plantCode(lockedOut.id, CODE, { failedAttempts: 5, revoked: true });
    await run("đã bị huỷ do sai 5 lần", lockedOut.email, CODE);

    await run("email chưa đăng ký", "khong-co-tai-khoan@test.local", CODE);

    const demo = await withCode();
    env.DEMO_READONLY_EMAILS = [...demoBefore, demo.user.email];
    await run("demo", demo.user.email, CODE);

    const inactive = await withCode(CODE, { isActive: false });
    await run("ngừng hoạt động", inactive.user.email, CODE);

    for (const { name, res } of results) {
      expect(res.status, name).toBe(400);
      expect(res.body, name).toEqual(INVALID);
    }
    expect(results).toHaveLength(8);
    // Demo và ngừng hoạt động: không đổi mật khẩu
    expect((await userRow(demo.user.id)).passwordHash).toBe(demo.user.passwordHash);
    expect((await userRow(inactive.user.id)).passwordHash).toBe(inactive.user.passwordHash);
  });

  it("TC-1012: còn 2 giây → 204; hết hạn 1 giây trước → 400", async () => {
    const live = await mkAccount();
    await plantCode(live.id, CODE, { expiresInSeconds: 5 });
    expect((await postReset(resetBody(live.email, CODE))).status).toBe(204);
    const dead = await mkAccount();
    await plantCode(dead.id, CODE, { expiresInSeconds: -1 });
    const res = await postReset(resetBody(dead.email, CODE));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_RESET_CODE");
  });

  it("TC-1013: sai 4 lần mã chưa bị huỷ; lần thứ 5 nhập ĐÚNG vẫn thành công", async () => {
    const { user, codeId } = await withCode();
    await wrongTimes(user.email, 4);
    const row = await codeRow(codeId);
    expect(row.failedAttempts).toBe(4);
    expect(row.revokedAt).toBeNull();
    expect((await postReset(resetBody(user.email, CODE))).status).toBe(204);
  });

  it("TC-1014: sai đúng 5 lần → huỷ mã; lần 6 dù đúng vẫn 400; gửi mã mới thì đặt lại được", async () => {
    const { user, codeId } = await withCode();
    await wrongTimes(user.email, 5);
    const row = await codeRow(codeId);
    expect(row.failedAttempts).toBe(5);
    expect(row.revokedAt).not.toBeNull();
    const sixth = await postReset(resetBody(user.email, CODE));
    expect(sixth.status).toBe(400);
    expect(sixth.body).toEqual(INVALID);
    expect((await userRow(user.id)).passwordHash).toBe(user.passwordHash);

    await ageCodes(user.id, 61);
    await requestCodeAndWait(user.email);
    const fresh = codeSentTo(user.email) ?? "";
    expect(fresh).toMatch(/^\d{6}$/);
    expect((await postReset(resetBody(user.email, fresh))).status).toBe(204);
  });

  it("TC-1016: mật khẩu sai quy tắc → 400 BAD_REQUEST, KHÔNG tăng failed_attempts, mã chưa mất", async () => {
    const { user, codeId } = await withCode();
    const bad = [
      { newPassword: "", confirmPassword: "x" },
      { newPassword: "abc1234", confirmPassword: "abc1234" },
      { newPassword: "a".repeat(63) + "12", confirmPassword: "a".repeat(63) + "12" },
      { newPassword: "abcdefghij", confirmPassword: "abcdefghij" },
      { newPassword: "1234567890", confirmPassword: "1234567890" },
      { newPassword: NEW_PASSWORD, confirmPassword: "Matkhau2027" },
    ];
    for (const pw of bad) {
      const res = await postReset({ email: user.email, code: CODE, ...pw });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    expect((await codeRow(codeId)).failedAttempts).toBe(0);
    expect((await postReset(resetBody(user.email, CODE))).status).toBe(204);
  });

  it("TC-1018: mã của A kèm email B → 400, failed_attempts của B +1, mật khẩu hai bên không đổi", async () => {
    const a = await withCode("111111");
    const b = await withCode("222222");
    const res = await postReset(resetBody(b.user.email, "111111"));
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID);
    expect((await codeRow(b.codeId)).failedAttempts).toBe(1);
    expect((await codeRow(a.codeId)).failedAttempts).toBe(0);
    expect((await userRow(a.user.id)).passwordHash).toBe(a.user.passwordHash);
    expect((await userRow(b.user.id)).passwordHash).toBe(b.user.passwordHash);
  });

  it("TC-1020: gửi mã lần 1, lùi cooldown, gửi lần 2 → cả hai mã đều dùng được; dùng mã nào thì mã còn lại bị huỷ", async () => {
    const user = await mkAccount();
    await requestCodeAndWait(user.email);
    const first = codeSentTo(user.email) ?? "";
    await ageCodes(user.id, 61);
    outbox().length = 0;
    await requestCodeAndWait(user.email);
    const second = codeSentTo(user.email) ?? "";
    expect((await postReset(resetBody(user.email, second))).status).toBe(204);
    const rows = await codeRows(user.id);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.usedAt !== null)).toHaveLength(1);
    expect(rows.filter((r) => r.revokedAt !== null)).toHaveLength(1);
    // Mã còn lại đã bị huỷ: không dùng được nữa (kể cả mã cũ)
    if (first !== second) {
      expect((await postReset(resetBody(user.email, first))).status).toBe(400);
    }
  });

  it("2 mã hợp lệ cùng lúc: dùng mã CŨ cũng được; mã mới bị huỷ sau khi đặt lại", async () => {
    const user = await mkAccount();
    const oldId = await plantCode(user.id, "111111", { agoSeconds: 300 });
    const newId = await plantCode(user.id, "222222", { agoSeconds: 10 });
    expect((await postReset(resetBody(user.email, "111111"))).status).toBe(204);
    expect((await codeRow(oldId)).usedAt).not.toBeNull();
    const other = await codeRow(newId);
    expect(other.usedAt).toBeNull();
    expect(other.revokedAt).not.toBeNull();
    expect((await postReset(resetBody(user.email, "222222"))).status).toBe(400);
  });

  it("nhập sai tăng failed_attempts của MỌI mã còn hiệu lực; sai 5 lần huỷ cả hai; lần 5 đúng (sau 4 sai) vẫn được", async () => {
    const user = await mkAccount();
    const a = await plantCode(user.id, "111111", { agoSeconds: 300 });
    const b = await plantCode(user.id, "222222", { agoSeconds: 10 });
    await wrongTimes(user.email, 4);
    for (const id of [a, b]) {
      const row = await codeRow(id);
      expect(row.failedAttempts).toBe(4);
      expect(row.revokedAt).toBeNull();
    }
    // lần thứ 5 nhập đúng mã mới: vẫn chấp nhận
    expect((await postReset(resetBody(user.email, "222222"))).status).toBe(204);

    const other = await mkAccount();
    const c = await plantCode(other.id, "111111", { agoSeconds: 300 });
    const d = await plantCode(other.id, "222222", { agoSeconds: 10 });
    await wrongTimes(other.email, 5);
    for (const id of [c, d]) {
      const row = await codeRow(id);
      expect(row.failedAttempts).toBe(5);
      expect(row.revokedAt).not.toBeNull();
    }
    // sau đó đúng mã nào cũng bị từ chối
    expect((await postReset(resetBody(other.email, "111111"))).status).toBe(400);
    expect((await postReset(resetBody(other.email, "222222"))).status).toBe(400);
  });

  it("TC-1103: sai tính theo tài khoản – A đã sai 4 lần, tạo mã B, 1 lần sai nữa huỷ A (5) còn B (1); 4 lần sai nữa huỷ B", async () => {
    const user = await mkAccount();
    const a = await plantCode(user.id, "111111", { agoSeconds: 300, failedAttempts: 4 });
    const b = await plantCode(user.id, "222222", { agoSeconds: 10 });
    await wrongTimes(user.email, 1);
    const rowA = await codeRow(a);
    const rowB = await codeRow(b);
    expect(rowA.failedAttempts).toBe(5);
    expect(rowA.revokedAt).not.toBeNull();
    expect(rowB.failedAttempts).toBe(1);
    expect(rowB.revokedAt).toBeNull();
    await wrongTimes(user.email, 4);
    const after = await codeRow(b);
    expect(after.failedAttempts).toBe(5);
    expect(after.revokedAt).not.toBeNull();
    expect((await postReset(resetBody(user.email, "222222"))).status).toBe(400);

    // B vẫn đúng được nếu nhập lúc còn hiệu lực
    const other = await mkAccount();
    await plantCode(other.id, "111111", { agoSeconds: 300, failedAttempts: 4 });
    await plantCode(other.id, "222222", { agoSeconds: 10 });
    await wrongTimes(other.email, 1);
    expect((await postReset(resetBody(other.email, "222222"))).status).toBe(204);
  });

  it("TC-1104: 2 mã cùng hiệu lực – dùng mã MỚI hoặc mã CŨ đều được; mã còn lại bị huỷ → 400", async () => {
    const first = await mkAccount();
    const fa = await plantCode(first.id, "111111", { agoSeconds: 300 });
    const fb = await plantCode(first.id, "222222", { agoSeconds: 10 });
    expect((await postReset(resetBody(first.email, "222222"))).status).toBe(204);
    expect((await codeRow(fb)).usedAt).not.toBeNull();
    expect((await codeRow(fa)).revokedAt).not.toBeNull();
    expect((await postReset(resetBody(first.email, "111111"))).status).toBe(400);
  });

  it("TC-1107: HMAC của mã nhập tính 1 lần; so timingSafeEqual với MỌI mã còn hiệu lực (không dừng sớm)", async () => {
    const cases: Array<[string, string]> = [
      ["mã khớp là dòng đầu (mới nhất)", "333333"],
      ["mã khớp là dòng cuối (cũ nhất)", "111111"],
      ["mã sai", WRONG],
    ];
    for (const [name, sent] of cases) {
      const user = await mkAccount();
      await plantCode(user.id, "111111", { agoSeconds: 300 });
      await plantCode(user.id, "222222", { agoSeconds: 200 });
      await plantCode(user.id, "333333", { agoSeconds: 10 });
      safeEqual.calls = 0;
      vi.mocked(codeModule.hashCode).mockClear();
      await postReset(resetBody(user.email, sent));
      expect(safeEqual.calls, name).toBe(3);
      expect(vi.mocked(codeModule.hashCode), name).toHaveBeenCalledTimes(1);
      expect(vi.mocked(codeModule.dummyVerify), name).not.toHaveBeenCalled();
    }
  });

  it("TC-1021 (QB-3): tài khoản bị ngừng sau khi nhận mã → 400, mật khẩu và token_version không đổi", async () => {
    const { user } = await withCode();
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    const res = await postReset(resetBody(user.email, CODE));
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID);
    const row = await userRow(user.id);
    expect(row.passwordHash).toBe(user.passwordHash);
    expect(row.tokenVersion).toBe(user.tokenVersion);
  });

  it("TC-1035: đổi PASSWORD_RESET_SECRET sau khi mã đã lưu → 400 (băm phụ thuộc bí mật)", async () => {
    const { user } = await withCode();
    env.PASSWORD_RESET_SECRET = "z".repeat(48);
    const res = await postReset(resetBody(user.email, CODE));
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID);
  });

  it("TC-1023: bcrypt.hash chạy ở mọi nhánh, trước transaction; dummyVerify ở nhánh không tài khoản / không có mã", async () => {
    const hashSpy = vi.spyOn(bcrypt, "hash");
    const dummy = vi.mocked(codeModule.dummyVerify);

    // email không có tài khoản
    await postReset(resetBody("khong-co@test.local", CODE));
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(dummy).toHaveBeenCalledTimes(1);

    // có tài khoản, không có mã còn hiệu lực
    hashSpy.mockClear();
    dummy.mockClear();
    const noCode = await mkAccount();
    await postReset(resetBody(noCode.email, CODE));
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(dummy).toHaveBeenCalledTimes(1);

    // có mã nhưng sai: so băm thật, không cần so giả
    hashSpy.mockClear();
    dummy.mockClear();
    const { user } = await withCode();
    const txSpy = vi.spyOn(prisma, "$transaction");
    await postReset(resetBody(user.email, WRONG));
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(dummy).not.toHaveBeenCalled();
    // bcrypt chạy TRƯỚC khi mở transaction (không giữ khoá trong lúc băm)
    expect(hashSpy.mock.invocationCallOrder[0]).toBeLessThan(
      txSpy.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("T-1: nhánh không có tài khoản / demo / ngừng mở transaction cùng hình dạng (số truy vấn khoá) với nhánh thật", async () => {
    // Cấu trúc, không đo ms (QB-1): mỗi nhánh mở đúng 1 transaction và chạy cùng số truy vấn khoá
    const real = await withCode();
    const demo = await mkAccount();
    const txQueries: number[] = [];
    const realTx = prisma.$transaction.bind(prisma) as (
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      opts?: unknown,
    ) => Promise<unknown>;
    vi.spyOn(prisma, "$transaction").mockImplementation(((
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      opts?: unknown,
    ) => {
      let count = 0;
      txQueries.push(0);
      const index = txQueries.length - 1;
      return realTx(
        (tx) =>
          fn(
            new Proxy(tx, {
              get(target, prop, receiver) {
                const value: unknown = Reflect.get(target, prop, receiver);
                if (prop === "$queryRaw" && typeof value === "function") {
                  return (...args: unknown[]) => {
                    count++;
                    txQueries[index] = count;
                    return (value as (...a: unknown[]) => unknown).apply(target, args);
                  };
                }
                return value;
              },
            }),
          ),
        opts,
      );
    }) as unknown as typeof prisma.$transaction);

    // nhánh thật, có mã nhưng sai
    await postReset(resetBody(real.user.email, WRONG));
    const realShape = [...txQueries];
    expect(realShape).toHaveLength(1);

    // không có tài khoản
    txQueries.length = 0;
    await postReset(resetBody("khong-co-t1@test.local", CODE));
    expect(txQueries).toEqual(realShape);

    // tài khoản demo
    txQueries.length = 0;
    env.DEMO_READONLY_EMAILS = [demo.email];
    await postReset(resetBody(demo.email, CODE));
    expect(txQueries).toEqual(realShape);
  });

  it("TC-1027: lỗi giữa chừng → rollback toàn bộ (mật khẩu, token_version, token MCP, mã), không thư", async () => {
    const { user, codeId } = await withCode();
    const { row: token } = await insertToken(user.id);
    vi.mocked(sessionsModule.revokeUserSessions).mockRejectedValueOnce(new Error("boom"));
    const res = await postReset(resetBody(user.email, CODE));
    expect(res.status).toBe(500);
    const row = await userRow(user.id);
    expect(row.passwordHash).toBe(user.passwordHash);
    expect(row.tokenVersion).toBe(user.tokenVersion);
    expect(
      (await prisma.mcpToken.findUniqueOrThrow({ where: { id: token.id } })).revokedAt,
    ).toBeNull();
    expect((await codeRow(codeId)).usedAt).toBeNull();
    await drainPasswordResetJobs();
    expect(outbox()).toHaveLength(0);
    // Mã vẫn dùng được sau lỗi
    expect((await postReset(resetBody(user.email, CODE))).status).toBe(204);
  });

  it("TC-1028: chờ khoá quá lâu (1205) hoặc transaction quá giờ (P2028) → 503 SERVER_BUSY, câu chung", async () => {
    const { user } = await withCode();
    const errors = [
      new Prisma.PrismaClientKnownRequestError("Transaction already closed: x", {
        code: "P2028",
        clientVersion: "7.10.1",
      }),
      new Prisma.PrismaClientKnownRequestError("Raw query failed. Code: 1205. Lock wait timeout", {
        code: "P2010",
        clientVersion: "7.10.1",
        meta: {
          driverAdapterError: {
            name: "DriverAdapterError",
            cause: { originalCode: "1205", kind: "mysql", message: "Lock wait" },
          },
        },
      }),
    ];
    for (const error of errors) {
      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(error);
      const res = await postReset(resetBody(user.email, CODE));
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        error: { code: "SERVER_BUSY", message: "Hệ thống đang bận, vui lòng thử lại" },
      });
    }
    expect((await codeRows(user.id))[0]?.usedAt).toBeNull();
  });
});

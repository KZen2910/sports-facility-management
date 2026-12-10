import type { Request } from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { captureLogs } from "../../lib/logger";
import { setErrorReporter } from "../../lib/errorReporter";
import { createHarness, freezeNow, aiWorld, type AiWorld } from "../../../test/aiFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { resetSharedAccountCache, isSharedAccount } from "../chat/chat.shared";
import { AiUpstreamError } from "./model/model-client";
import { textStep, toolUseBlock, toolUseStep } from "./model/fake";

// Lượt theo ngày, bộ đếm phút và lỗi upstream (TC-077, 078, 080, 081, 086, 097). Cần MySQL test.
// KHÔNG gọi Anthropic thật.
const resetUsage = () => prisma.aiUsageDay.deleteMany({});
const ok = (n: number) => Array.from({ length: n }, () => textStep("Chào bạn"));

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  await resetUsage();
});
afterEach(async () => {
  vi.useRealTimers();
  setErrorReporter(undefined);
  resetSharedAccountCache();
  await resetUsage();
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("TC-077 khách: 30 lượt / ngày", () => {
  it("30 lần đầu 200 (remaining giảm đúng); lần 31 → 429 AI_QUOTA_EXCEEDED kèm resetAt 00:00 giờ VN", async () => {
    const { cookie } = await createCustomer();
    const h = createHarness({ script: ok(30) });
    for (let i = 1; i <= 30; i++) {
      const res = await h.ask(cookie, "xin chào");
      expect(res.status, `lần ${i}`).toBe(200);
      expect(res.body.meta.quota).toEqual({
        limit: 30,
        remaining: 30 - i,
        resetAt: "2026-12-10T17:00:00.000Z",
      });
    }
    const over = await h.ask(cookie, "xin chào");
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe("AI_QUOTA_EXCEEDED");
    expect(over.body.error.details).toEqual({ resetAt: "2026-12-10T17:00:00.000Z" });
    expect(over.body.error.message).toContain("hết lượt hỏi Rái Cá AI");
    expect(h.fake.callCount).toBe(30);
    expect((await h.status(cookie)).body.data.quota.remaining).toBe(0);
    // 00:00 giờ VN: lượt mở lại
    vi.setSystemTime(new Date("2026-12-10T17:00:00.000Z"));
    h.fake.load(ok(1));
    expect((await h.ask(cookie, "xin chào")).status).toBe(200);
  });
});

describe("TC-078 vãng lai: 10 lượt / ngày / IP", () => {
  it("lần 11 → 429; IP khác vẫn 200 (khoá theo clientKey)", async () => {
    const byHeader = (req: Request) => String(req.headers["x-test-ip"] ?? "none");
    const h = createHarness({ script: ok(30), guestKey: byHeader });
    const ip = (value: string) => ({ "x-test-ip": value });
    for (let i = 0; i < 10; i++) {
      expect((await h.ask(undefined, "xin chào", ip("1.1.1.1"))).status).toBe(200);
    }
    const over = await h.ask(undefined, "xin chào", ip("1.1.1.1"));
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe("AI_QUOTA_EXCEEDED");
    expect((await h.ask(undefined, "xin chào", ip("2.2.2.2"))).status).toBe(200);
  });

  it("x-forwarded-for tự khai KHÔNG tạo lượt mới (clientKey, trust proxy tắt)", async () => {
    const h = createHarness({ script: ok(20) });
    for (let i = 0; i < 10; i++) {
      const res = await h.ask(undefined, "xin chào", { "x-forwarded-for": `9.9.9.${i}` });
      expect(res.status).toBe(200);
    }
    const spoof = await h.ask(undefined, "xin chào", { "x-forwarded-for": "8.8.8.8" });
    expect(spoof.status).toBe(429);
  });
});

describe("Lượt cuối khi nhiều request song song", () => {
  it("vãng lai còn 1 lượt, gửi 4 câu cùng lúc → đúng 1 câu 200, còn lại 429 AI_QUOTA_EXCEEDED", async () => {
    const byHeader = (req: Request) => String(req.headers["x-test-ip"] ?? "none");
    const h = createHarness({ script: ok(20), guestKey: byHeader });
    const ip = { "x-test-ip": "3.3.3.3" };
    for (let i = 0; i < 9; i++) {
      expect((await h.ask(undefined, "xin chào", ip)).status).toBe(200);
    }
    const results = await Promise.all(
      Array.from({ length: 4 }, () => h.ask(undefined, "xin chào", ip)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 429, 429, 429]);
    for (const r of results.filter((x) => x.status === 429)) {
      expect(r.body.error.code).toBe("AI_QUOTA_EXCEEDED");
    }
    expect(h.fake.callCount).toBe(10);
  });
});

describe("TC-080 chỉ trừ lượt khi 200", () => {
  it("503 UPSTREAM, 400 và 429 phút KHÔNG trừ; refusal (200) CÓ trừ; confirm / dismiss không trừ", async () => {
    const w: AiWorld = await aiWorld();
    const h = createHarness({
      minuteLimit: 4,
      script: [
        { throws: new AiUpstreamError("AI_CONNECTION") },
        { content: [], stopReason: "refusal" },
      ],
    });
    const remaining = async () => (await h.status(w.an.cookie)).body.data.quota.remaining as number;
    expect(await remaining()).toBe(30);
    expect((await h.ask(w.an.cookie, "câu 1")).status).toBe(503);
    expect(await remaining()).toBe(30);
    const bad = await h.send("post", "/api/ai/ask", w.an.cookie, { messages: [] });
    expect(bad.status).toBe(400);
    expect(await remaining()).toBe(30);
    expect((await h.ask(w.an.cookie, "câu 3")).body.data.kind).toBe("refusal");
    expect(await remaining()).toBe(29);
    // dismiss / confirm không trừ lượt AI
    await h.dismiss(w.an.cookie, "7c9e6679-7425-40de-944b-e07fc1f90ae7");
    await h.confirm(w.an.cookie, "7c9e6679-7425-40de-944b-e07fc1f90ae7");
    expect(await remaining()).toBe(29);
    // câu thứ 4 trong phút là câu cuối được phép; câu 5 → 429 phút, không trừ lượt
    h.fake.load([textStep("ok")]);
    expect((await h.ask(w.an.cookie, "câu 4")).status).toBe(200);
    const rate = await h.ask(w.an.cookie, "câu 5");
    expect(rate.status).toBe(429);
    expect(rate.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(await remaining()).toBe(28);
  });
});

describe("TC-081 tài khoản demo dùng chung", () => {
  it("khoá user:<id>:<ip>: mỗi IP có lượt riêng; tài khoản thường dùng chung một bộ đếm", async () => {
    const shared = await createCustomer();
    const normal = await createCustomer();
    await isSharedAccount(shared.user.id, Date.now(), [shared.user.email], []); // nạp cache "dùng chung"
    const h = createHarness({ script: ok(80), trustProxy: true });
    const from = (ip: string) => ({ "x-forwarded-for": ip });

    for (let i = 0; i < 30; i++) {
      expect((await h.ask(shared.cookie, "xin chào", from("1.1.1.1"))).status).toBe(200);
    }
    expect((await h.ask(shared.cookie, "xin chào", from("1.1.1.1"))).status).toBe(429);
    // IP khác: lượt riêng, không bị người lạ dùng hết
    const other = await h.ask(shared.cookie, "xin chào", from("2.2.2.2"));
    expect(other.status).toBe(200);
    expect(other.body.meta.quota.remaining).toBe(29);

    // tài khoản thường: IP không tách khoá
    for (let i = 0; i < 30; i++) {
      await h.ask(normal.cookie, "xin chào", from(`3.3.3.${i % 5}`));
    }
    expect((await h.ask(normal.cookie, "xin chào", from("4.4.4.4"))).status).toBe(429);
  });
});

describe("TC-097 bộ đếm phút", () => {
  it("5 câu OK, câu 6 → 429 TOO_MANY_REQUESTS; lượt ngày không trừ ở câu 429; phút sau lại được", async () => {
    const h = createHarness({ minuteLimit: 5, script: ok(10) });
    for (let i = 0; i < 5; i++) expect((await h.ask(undefined, "xin chào")).status).toBe(200);
    const limited = await h.ask(undefined, "xin chào");
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn hỏi nhanh quá, đợi một chút rồi hỏi tiếp nhé",
    });
    expect(h.fake.callCount).toBe(5);
    expect((await h.status()).body.data.quota.remaining).toBe(5);
    vi.setSystemTime(new Date(Date.now() + 61_000));
    expect((await h.ask(undefined, "xin chào")).status).toBe(200);
  });

  it("đếm MỌI request, kể cả request lỗi 400", async () => {
    const h = createHarness({ minuteLimit: 3, script: ok(5) });
    for (let i = 0; i < 3; i++) {
      expect((await h.send("post", "/api/ai/ask", undefined, { messages: [] })).status).toBe(400);
    }
    expect((await h.ask(undefined, "xin chào")).status).toBe(429);
  });

  it("khoá theo người: khách A đủ phút, khách B vẫn hỏi được; vãng lai theo IP", async () => {
    const a = await createCustomer();
    const b = await createCustomer();
    const h = createHarness({ minuteLimit: 2, script: ok(10) });
    expect((await h.ask(a.cookie, "1")).status).toBe(200);
    expect((await h.ask(a.cookie, "2")).status).toBe(200);
    expect((await h.ask(a.cookie, "3")).status).toBe(429);
    expect((await h.ask(b.cookie, "1")).status).toBe(200);
    expect((await h.ask(undefined, "1")).status).toBe(200); // IP vãng lai tính riêng
  });
});

describe("TC-086 lỗi từ Anthropic", () => {
  const cases: Array<[string, AiUpstreamError, string]> = [
    ["timeout", new AiUpstreamError("AI_TIMEOUT", "APIConnectionTimeoutError"), "AI_TIMEOUT"],
    ["connection", new AiUpstreamError("AI_CONNECTION", "APIConnectionError"), "AI_CONNECTION"],
    ["rate limit", new AiUpstreamError("AI_RATE_LIMIT", "RateLimitError"), "AI_RATE_LIMIT"],
    ["authentication", new AiUpstreamError("AI_AUTH", "AuthenticationError"), "AI_AUTH"],
    ["APIError 500", new AiUpstreamError("AI_API_500", "InternalServerError"), "AI_API_500"],
  ];

  it.each(cases)(
    "%s → 503 UPSTREAM, không trừ lượt ngày, log errorCode %s",
    async (_name, error, code) => {
      const logs = captureLogs();
      const h = createHarness({ script: [{ throws: error }, textStep("Chào lại")] });
      const res = await h.ask(undefined, "xin chào");
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({
        code: "AI_UNAVAILABLE",
        details: { reason: "UPSTREAM" },
      });
      expect(JSON.stringify(res.body)).not.toContain(code); // không lộ mã nội bộ cho client
      const turn = logs.entries().find((e) => e.msg === "ai.turn");
      logs.stop();
      expect(turn).toMatchObject({ errorCode: code, audience: "guest" });
      expect((await h.status()).body.data.quota.remaining).toBe(10); // không trừ lượt
      // câu sau gọi lại bình thường
      const next = await h.ask(undefined, "xin chào");
      expect(next.status).toBe(200);
      expect(next.body.meta.quota.remaining).toBe(9);
    },
  );

  it("vẫn trừ bộ đếm phút: 3 lỗi 503 liên tiếp rồi câu thứ 4 → 429", async () => {
    const h = createHarness({
      minuteLimit: 3,
      script: Array.from({ length: 4 }, () => ({ throws: new AiUpstreamError("AI_CONNECTION") })),
    });
    for (let i = 0; i < 3; i++) expect((await h.ask(undefined, "xin chào")).status).toBe(503);
    const res = await h.ask(undefined, "xin chào");
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("lỗi sau khi đã có usage → vẫn ghi chi phí vào ai_usage_days, không trừ lượt", async () => {
    const w = await aiWorld();
    const h = createHarness({
      script: [
        toolUseStep([toolUseBlock("chinh_sach", { chu_de: "huy_don" })], {
          usage: { input: 1000, output: 100 },
        }),
        { throws: new AiUpstreamError("AI_API_500", "InternalServerError") },
      ],
    });
    const res = await h.ask(w.an.cookie, "huỷ trước bao lâu");
    expect(res.status).toBe(503);
    const row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({
      turns: 2,
      inputTokens: 1000,
      outputTokens: 100,
      costMicroUsd: 150,
    });
    expect((await h.status(w.an.cookie)).body.data.quota.remaining).toBe(30);
  });

  it("AuthenticationError: báo người vận hành (logger.error + reporter) chỉ với tên lớp lỗi", async () => {
    const reported: unknown[] = [];
    setErrorReporter((err) => reported.push(err));
    const logs = captureLogs();
    const h = createHarness({
      script: [{ throws: new AiUpstreamError("AI_AUTH", "AuthenticationError") }],
    });
    await h.ask(undefined, "xin chào");
    const errors = logs.entries().filter((e) => e.level === 50);
    logs.stop();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ msg: "ai.auth.failed", errorName: "AuthenticationError" });
    expect(reported).toHaveLength(1);
    expect((reported[0] as Error).name).toBe("AuthenticationError");
    expect((reported[0] as Error).message).toBe("AI_AUTH");
  });

  it("max_tokens không có chữ → 503 UPSTREAM, không trừ lượt", async () => {
    const h = createHarness({ script: [{ content: [], stopReason: "max_tokens" }] });
    const res = await h.ask(undefined, "xin chào");
    expect(res.status).toBe(503);
    expect(res.body.error.details).toEqual({ reason: "UPSTREAM" });
    expect((await h.status()).body.data.quota.remaining).toBe(10);
  });
});

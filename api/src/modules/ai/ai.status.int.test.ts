import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { NOW, createHarness, freezeNow } from "../../../test/aiFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { recordUsage } from "./ai.usage";
import { textStep } from "./model/fake";

// GET /api/ai/status, công tắc, phiên, ngân sách ngày, ghi chi phí (TC-071, 082, 083, 085, 092, 093).
// Cần MySQL test. KHÔNG gọi Anthropic thật.
const resetUsage = () => prisma.aiUsageDay.deleteMany({});
const setToday = (costMicroUsd: number, guestCostMicroUsd = 0) =>
  prisma.aiUsageDay.upsert({
    where: { day: new Date("2026-12-10T00:00:00.000Z") },
    create: {
      day: new Date("2026-12-10T00:00:00.000Z"),
      costMicroUsd,
      guestCostMicroUsd: BigInt(guestCostMicroUsd),
    },
    update: { costMicroUsd, guestCostMicroUsd: BigInt(guestCostMicroUsd) },
  });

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
  await resetUsage();
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("TC-071 công tắc AI_ENABLED / thiếu khoá (client = null)", () => {
  it("status OFF; /ask 503 AI_UNAVAILABLE reason OFF; mô hình không được gọi", async () => {
    const h = createHarness({ client: null });
    const status = await h.status();
    expect(status.status).toBe(200);
    expect(status.body.data).toEqual({ available: false, reason: "OFF", quota: null });
    const ask = await h.ask(undefined, "xin chào");
    expect(ask.status).toBe(503);
    expect(ask.body.error).toMatchObject({ code: "AI_UNAVAILABLE", details: { reason: "OFF" } });
    expect(ask.body.error.message).toContain("tạm nghỉ");
    expect(h.fake.callCount).toBe(0);
    const { cookie } = await createCustomer();
    expect((await h.status(cookie)).body.data.reason).toBe("OFF");
    expect((await h.ask(cookie, "xin chào")).status).toBe(503);
  });

  it("mặc định của app: AI_ENABLED=false trong môi trường test → client null (không gọi Anthropic)", () => {
    expect(env.AI_ENABLED).toBe(false);
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });
});

describe("status khi AI bật", () => {
  it("vãng lai: 10 lượt; khách: 30 lượt; resetAt là 00:00 giờ VN kế tiếp", async () => {
    const h = createHarness({ script: [] });
    const guest = await h.status();
    expect(guest.status).toBe(200);
    expect(guest.body.data).toEqual({
      available: true,
      reason: null,
      quota: { limit: 10, remaining: 10, resetAt: "2026-12-10T17:00:00.000Z" },
    });
    const { cookie } = await createCustomer();
    const customer = await h.status(cookie);
    expect(customer.body.data.quota).toEqual({
      limit: 30,
      remaining: 30,
      resetAt: "2026-12-10T17:00:00.000Z",
    });
    expect(guest.headers["cache-control"]).toBe("no-store");
  });
});

describe("TC-092 status theo vai trò", () => {
  it("Nhân viên / Quản lý: available false, reason ROLE, quota null", async () => {
    const h = createHarness({ script: [] });
    for (const role of [Role.STAFF, Role.ADMIN]) {
      const { cookie } = await createCustomer({ role });
      const res = await h.status(cookie);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ available: false, reason: "ROLE", quota: null });
    }
  });
});

describe("TC-093 phiên hết hạn", () => {
  it("cookie hết hạn / sai chữ ký → 401 SESSION_EXPIRED kèm xoá cookie, không hạ xuống vãng lai", async () => {
    const h = createHarness({ script: [textStep("không được tới đây")] });
    const { user } = await createCustomer();
    const sign = (secret: string, expiresIn: number) =>
      `access_token=${jwt.sign({ role: Role.CUSTOMER }, secret, {
        subject: String(user.id),
        expiresIn,
        algorithm: "HS256",
      })}`;
    const bad = [
      sign(env.JWT_SECRET, -60),
      sign(randomBytes(32).toString("hex"), 3600),
      "access_token=rac",
    ];
    for (const cookie of bad) {
      for (const res of [await h.status(cookie), await h.ask(cookie, "xin chào")]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("SESSION_EXPIRED");
        const setCookie = (res.headers["set-cookie"] ?? []) as string[];
        expect(setCookie.join(";")).toMatch(/access_token=;/);
      }
    }
    expect(h.fake.callCount).toBe(0);
    // không cookie → vãng lai, 200
    expect((await h.status()).status).toBe(200);
  });
});

describe("TC-082 / TC-083 ngân sách ngày", () => {
  it("999.999 → 200; 1.000.000 → 503 BUDGET cho cả vãng lai và khách; status BUDGET; sang ngày VN mới chạy lại", async () => {
    const budget = 1_000_000;
    const h = createHarness({
      budgetMicroUsd: budget,
      script: [textStep("Chào bạn"), textStep("ngày mới")],
    });
    const { cookie } = await createCustomer();
    await setToday(999_999);
    expect((await h.status()).body.data.available).toBe(true);
    expect((await h.ask(undefined, "xin chào")).status).toBe(200);
    expect(h.fake.callCount).toBe(1);

    await setToday(1_000_000);
    expect((await h.status()).body.data).toEqual({
      available: false,
      reason: "BUDGET",
      quota: null,
    });
    expect((await h.status(cookie)).body.data.reason).toBe("BUDGET");
    for (const who of [undefined, cookie]) {
      const res = await h.ask(who, "xin chào");
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({
        code: "AI_UNAVAILABLE",
        details: { reason: "BUDGET" },
      });
    }
    expect(h.fake.callCount).toBe(1); // mô hình không được gọi nữa

    // 00:00 giờ VN ngày 11/12 (= 17:00 UTC): ngân sách ngày mới
    vi.setSystemTime(new Date("2026-12-10T17:00:00.000Z"));
    const next = await h.ask(undefined, "xin chào");
    expect(next.status).toBe(200);
    expect(h.fake.callCount).toBe(2);
  });

  it("chi phí của lượt thành công được cộng vào ai_usage_days (token + micro-USD)", async () => {
    const h = createHarness({
      script: [
        textStep("ok", { usage: { input: 2000, output: 300, cacheRead: 5000, cacheWrite: 1000 } }),
      ],
    });
    await h.ask(undefined, "xin chào");
    const row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({
      turns: 1,
      inputTokens: 2000,
      outputTokens: 300,
      cacheReadTokens: 5000,
      cacheWriteTokens: 1000,
      // 2000x0,1 + 300x0,5 + 5000x0,01 + 1000x0,125 = 200 + 150 + 50 + 125
      costMicroUsd: 525,
    });
    expect(row.day.toISOString().slice(0, 10)).toBe("2026-12-10");
  });

  it("AI_DAILY_BUDGET_USD=0 → AI tắt theo ngân sách ngay (BUDGET)", async () => {
    const h = createHarness({ budgetMicroUsd: 0, script: [textStep("không được tới đây")] });
    expect((await h.status()).body.data).toEqual({
      available: false,
      reason: "BUDGET",
      quota: null,
    });
    const res = await h.ask(undefined, "xin chào");
    expect(res.status).toBe(503);
    expect(res.body.error.details).toEqual({ reason: "BUDGET" });
    expect(h.fake.callCount).toBe(0);
  });
});

describe("M-1 phần ngân sách riêng của vãng lai (40%)", () => {
  const budget = 1_000_000;

  it("phần vãng lai hết (400.000): chỉ vãng lai nhận 503 BUDGET và status BUDGET; khách đăng nhập vẫn dùng", async () => {
    const h = createHarness({
      budgetMicroUsd: budget,
      script: [textStep("Chào khách")],
    });
    const { cookie } = await createCustomer();
    await setToday(400_000, 400_000);

    expect((await h.status()).body.data).toEqual({
      available: false,
      reason: "BUDGET",
      quota: null,
    });
    const guest = await h.ask(undefined, "xin chào");
    expect(guest.status).toBe(503);
    expect(guest.body.error).toMatchObject({
      code: "AI_UNAVAILABLE",
      details: { reason: "BUDGET" },
    });
    expect(h.fake.callCount).toBe(0);

    expect((await h.status(cookie)).body.data.available).toBe(true);
    expect((await h.ask(cookie, "xin chào")).status).toBe(200);
    expect(h.fake.callCount).toBe(1);
  });

  it("phần vãng lai còn 1 micro-USD (399.999) → vãng lai vẫn hỏi được", async () => {
    const h = createHarness({ budgetMicroUsd: budget, script: [textStep("ok")] });
    await setToday(399_999, 399_999);
    expect((await h.status()).body.data.available).toBe(true);
    expect((await h.ask(undefined, "xin chào")).status).toBe(200);
  });

  it("tổng ngân sách hết (dù phần vãng lai chưa hết) → cả khách đăng nhập nhận 503 BUDGET", async () => {
    const h = createHarness({ budgetMicroUsd: budget, script: [textStep("không tới đây")] });
    const { cookie } = await createCustomer();
    await setToday(budget, 0);
    expect((await h.status(cookie)).body.data.reason).toBe("BUDGET");
    const res = await h.ask(cookie, "xin chào");
    expect(res.status).toBe(503);
    expect(res.body.error.details).toEqual({ reason: "BUDGET" });
    expect(h.fake.callCount).toBe(0);
  });

  it("chi phí vãng lai cộng vào guest_cost_micro_usd; chi phí khách đăng nhập thì không", async () => {
    const usage = { usage: { input: 2000, output: 300, cacheRead: 5000, cacheWrite: 1000 } };
    const h = createHarness({ script: [textStep("a", usage), textStep("b", usage)] });
    const { cookie } = await createCustomer();
    await h.ask(undefined, "xin chào");
    let row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({ costMicroUsd: 525, guestCostMicroUsd: 525n });
    await h.ask(cookie, "xin chào");
    row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({ costMicroUsd: 1050, guestCostMicroUsd: 525n });
  });

  it("cộng guest_cost nguyên tử khi nhiều lượt vãng lai song song", async () => {
    const usage = { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 };
    await Promise.all(Array.from({ length: 10 }, () => recordUsage(NOW, usage, 1, true)));
    const row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({ costMicroUsd: 1500, guestCostMicroUsd: 1500n });
  });
});

describe("TC-085 cộng ai_usage_days nguyên tử", () => {
  it("nhiều lần cộng song song → tổng đúng, không mất cập nhật", async () => {
    const usage = { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 };
    await Promise.all(Array.from({ length: 10 }, () => recordUsage(NOW, usage, 1)));
    const row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({
      turns: 10,
      inputTokens: 10_000,
      outputTokens: 1_000,
      costMicroUsd: 10 * 150,
    });
    expect(await prisma.aiUsageDay.count()).toBe(1);
  });

  it("hai lần cộng song song (Promise.all) → đúng tổng", async () => {
    const usage = { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 };
    const [a, b] = await Promise.all([recordUsage(NOW, usage, 1), recordUsage(NOW, usage, 2)]);
    expect(a).toBe(6);
    expect(b).toBe(6);
    const row = await prisma.aiUsageDay.findFirstOrThrow();
    expect(row).toMatchObject({ turns: 3, inputTokens: 20, outputTokens: 20, costMicroUsd: 12 });
  });

  it("ngày VN khác nhau là hai dòng riêng", async () => {
    const usage = { input: 10, output: 0, cacheRead: 0, cacheWrite: 0 };
    await recordUsage(new Date("2026-12-10T16:59:59.000Z"), usage, 1); // 10/12 giờ VN
    await recordUsage(new Date("2026-12-10T17:00:00.000Z"), usage, 1); // 11/12 giờ VN
    expect(await prisma.aiUsageDay.count()).toBe(2);
  });
});

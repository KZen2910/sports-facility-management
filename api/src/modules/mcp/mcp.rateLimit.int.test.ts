import express, { type RequestHandler } from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { ensureTestDatabase } from "../../../test/db";
import {
  ACCEPT,
  NOW,
  freezeNow,
  insertToken,
  mkUser,
  newTokenString,
  setMcpEnabled,
} from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { MCP_IP_PER_15_MIN, MCP_MESSAGES } from "./mcp.config";
import { createMcpRouter } from "./mcp.routes";
import {
  McpDailyQuota,
  createMcpBadTokenGuard,
  createMcpDailyQuota,
  createMcpIpLimiter,
  createMcpTokenLimiter,
  withMcpIpLimit,
} from "./mcp.rateLimit";

// TC-140..TC-147: giới hạn với giá trị THẬT (60 / phút / token, 1.000 / ngày VN, 10 token sai / 15 phút,
// trần IP) dựng bằng router riêng; mặc định của app thật được nới khi NODE_ENV=test.
const LIST = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };

const mini = (opts: Parameters<typeof createMcpRouter>[0], ipWrap?: RequestHandler) => {
  const a = express();
  a.set("trust proxy", true);
  a.use(express.json());
  if (ipWrap) a.use("/api", ipWrap);
  a.use("/api/mcp", createMcpRouter(opts));
  a.use("/api/other", (_req, res) => {
    res.json({ ok: true });
  });
  a.use(notFoundHandler);
  a.use(errorHandler);
  return a;
};
const hit = (a: express.Express, token: string, ip = "10.0.0.1", body: unknown = LIST) =>
  request(a)
    .post("/api/mcp")
    .set("Accept", ACCEPT)
    .set("X-Forwarded-For", ip)
    .set("Authorization", `Bearer ${token}`)
    .send(body as object);

let userA: Awaited<ReturnType<typeof mkUser>>;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  userA = await mkUser(Role.CUSTOMER, "Khách An");
});
afterEach(async () => {
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("60 / phút / token (TC-140..TC-142)", () => {
  it("TC-140 60 request đầu 200, thứ 61 → 429, sau 61 giây lại 200", async () => {
    const a = mini({ tokenLimiter: createMcpTokenLimiter(60) });
    const { token } = await insertToken(userA.user.id);
    for (let i = 0; i < 60; i++) expect((await hit(a, token)).status, `lần ${i + 1}`).toBe(200);
    const over = await hit(a, token);
    expect(over.status).toBe(429);
    expect(over.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: MCP_MESSAGES.tooManyCalls,
    });
    vi.setSystemTime(new Date(NOW.getTime() + 61_000));
    expect((await hit(a, token)).status).toBe(200);
  });

  it("TC-141 initialize, tools/list, tools/call đều tính vào 60", async () => {
    const a = mini({ tokenLimiter: createMcpTokenLimiter(60) });
    const { token } = await insertToken(userA.user.id);
    const bodies = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "q", version: "1" },
        },
      },
      LIST,
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "chinh_sach", arguments: {} },
      },
    ];
    for (let i = 0; i < 60; i++)
      expect((await hit(a, token, "10.0.0.1", bodies[i % 3])).status).toBe(200);
    expect((await hit(a, token, "10.0.0.1", bodies[0])).status).toBe(429);
  });

  it("TC-142 giới hạn theo token; hai token của một người dùng chung quota ngày", async () => {
    const quota = new McpDailyQuota(100);
    const a = mini({
      tokenLimiter: createMcpTokenLimiter(3),
      dailyQuota: createMcpDailyQuota(quota),
    });
    const t1 = (await insertToken(userA.user.id)).token;
    const t2 = (await insertToken(userA.user.id)).token;
    for (let i = 0; i < 3; i++) await hit(a, t1);
    expect((await hit(a, t1)).status).toBe(429);
    expect((await hit(a, t2)).status).toBe(200);
    // 3 lần token 1 + 1 lần token 2 đều tính vào quota ngày (lần 429 của token 1 chạy trước quota nên không tính)
    expect(quota.used(userA.user.id, new Date())).toBe(4);
  });
});

describe("quota ngày VN (TC-143, TC-144)", () => {
  for (const tz of ["UTC", "America/New_York"]) {
    it(`TC-143 1.000 OK, 1.001 bị chặn, reset đúng 00:00 giờ VN (TZ=${tz})`, () => {
      const old = process.env["TZ"];
      process.env["TZ"] = tz;
      try {
        const q = new McpDailyQuota(1000);
        const day = new Date("2026-12-10T10:00:00Z"); // 17:00 VN
        for (let i = 0; i < 1000; i++) expect(q.take(1, day)).toBe(true);
        expect(q.take(1, day)).toBe(false);
        expect(q.take(1, new Date("2026-12-10T16:59:59Z"))).toBe(false); // 23:59:59 VN
        expect(q.take(1, new Date("2026-12-10T17:00:00Z"))).toBe(true); // 00:00:00 VN hôm sau
        expect(q.resetAt(day).toISOString()).toBe("2026-12-10T17:00:00.000Z");
      } finally {
        if (old === undefined) delete process.env["TZ"];
        else process.env["TZ"] = old;
      }
    });
  }

  it("TC-143/144 qua HTTP: hết quota → 429 cùng câu; người khác không bị ảnh hưởng", async () => {
    const a = mini({ dailyQuota: createMcpDailyQuota(new McpDailyQuota(2)) });
    const binh = await mkUser(Role.CUSTOMER, "Khách Bình");
    const tb = (await insertToken(binh.user.id)).token;
    const ta = (await insertToken(userA.user.id)).token;
    await hit(a, tb);
    await hit(a, tb);
    const over = await hit(a, tb);
    expect(over.status).toBe(429);
    expect(over.body.error.message).toBe(MCP_MESSAGES.tooManyCalls);
    expect((await hit(a, ta)).status).toBe(200);
  });
});

describe("token sai theo IP (TC-145, TC-146)", () => {
  it("TC-145 10 lần sai 401, lần 11 sai 429, token ĐÚNG cùng IP vẫn 200, IP khác 401, sau 15 phút token sai lại 401", async () => {
    const a = mini({ badTokenGuard: createMcpBadTokenGuard(10) });
    const { token } = await insertToken(userA.user.id);
    for (let i = 0; i < 10; i++)
      expect((await hit(a, newTokenString(), "1.1.1.1")).status).toBe(401);
    expect((await hit(a, newTokenString(), "1.1.1.1")).status).toBe(429);
    // M2: token đúng không bao giờ bị bộ đếm token sai chặn (IP dùng chung)
    expect((await hit(a, token, "1.1.1.1")).status).toBe(200);
    expect((await hit(a, newTokenString(), "1.1.1.1")).status).toBe(429);
    expect((await hit(a, newTokenString(), "2.2.2.2")).status).toBe(401);
    vi.setSystemTime(new Date(NOW.getTime() + 15 * 60_000 + 1000));
    expect((await hit(a, newTokenString(), "1.1.1.1")).status).toBe(401);
  });

  it("TC-146 request đúng không tăng bộ đếm token sai; 429 của 60/phút không tính là token sai", async () => {
    const a = mini({
      badTokenGuard: createMcpBadTokenGuard(10),
      tokenLimiter: createMcpTokenLimiter(50),
    });
    const { token } = await insertToken(userA.user.id);
    for (let i = 0; i < 50; i++) expect((await hit(a, token, "3.3.3.3")).status).toBe(200);
    expect((await hit(a, token, "3.3.3.3")).status).toBe(429); // trần 50 / phút của token
    for (let i = 0; i < 10; i++)
      expect((await hit(a, newTokenString(), "3.3.3.3")).status).toBe(401);
    expect((await hit(a, newTokenString(), "3.3.3.3")).status).toBe(429);
  });

  it("TC-203 token đúng không tăng bộ đếm; ngưỡng đếm cả thiếu / sai dạng header", async () => {
    const a = mini({ badTokenGuard: createMcpBadTokenGuard(3) });
    const { token } = await insertToken(userA.user.id);
    for (let i = 0; i < 20; i++) expect((await hit(a, token, "4.4.4.4")).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await hit(a, "khong-hop-le", "4.4.4.4")).status).toBe(401);
    expect((await hit(a, "khong-hop-le", "4.4.4.4")).status).toBe(429);
    expect((await hit(a, token, "4.4.4.4")).status).toBe(200);
  });
});

describe("trần IP riêng của /api/mcp (TC-147)", () => {
  it("TC-147 không bị trần chung; chỉ bị trần riêng; route khác vẫn theo mức chung", async () => {
    expect(MCP_IP_PER_15_MIN).toBe(1500);
    const general = createRateLimiter({ windowMs: 15 * 60_000, limit: 5, message: "chung" });
    const a = mini({}, withMcpIpLimit(general, createMcpIpLimiter(12)));
    const { token } = await insertToken(userA.user.id);
    for (let i = 0; i < 12; i++) expect((await hit(a, token)).status, `lần ${i + 1}`).toBe(200);
    expect((await hit(a, token)).status).toBe(429);
    const ip = "9.9.9.9";
    for (let i = 0; i < 5; i++) {
      expect((await request(a).get("/api/other").set("X-Forwarded-For", ip)).status).toBe(200);
    }
    expect((await request(a).get("/api/other").set("X-Forwarded-For", ip)).status).toBe(429);
  });
});

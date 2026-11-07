import { randomBytes } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER, createRateLimiter } from "./rateLimit";

// CAO-1: server Next gọi API thay trình duyệt nên req.ip là IP server Next.
// API chỉ đếm theo x-client-ip khi x-internal-key đúng; ngược lại đếm theo req.ip.

// Sinh lúc chạy test, không viết chuỗi giống secret vào code (gitleaks).
const INTERNAL_KEY = randomBytes(32).toString("hex");
const WRONG_KEY = randomBytes(32).toString("hex");

const appWith = (internalApiKey: string | undefined, limit = 1) => {
  const app = express();
  app.set("trust proxy", 0);
  app.get(
    "/ok",
    createRateLimiter({ windowMs: 60_000, limit, message: "x", internalApiKey }),
    (_q, s) => {
      s.json({ ok: true });
    },
  );
  return app;
};

const call = (app: express.Express, headers: Record<string, string> = {}) =>
  request(app).get("/ok").set(headers);

describe("rate limit theo IP người dùng do server Next chuyển tiếp (CAO-1)", () => {
  it("khoá đúng + x-client-ip khác nhau → đếm riêng, A chạm giới hạn không chặn B", async () => {
    const app = appWith(INTERNAL_KEY);
    const a = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "203.0.113.10" };
    const b = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "203.0.113.20" };
    expect((await call(app, a)).status).toBe(200);
    expect((await call(app, a)).status).toBe(429);
    expect((await call(app, b)).status).toBe(200);
    // Request không qua Next (đếm theo req.ip) cũng không bị A chặn
    expect((await call(app)).status).toBe(200);
  });

  it("IPv6 cùng subnet /56 bị gom chung (giữ hành vi mặc định của thư viện)", async () => {
    const app = appWith(INTERNAL_KEY);
    const h = (ip: string) => ({ [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: ip });
    expect((await call(app, h("2001:db8:0:1::1"))).status).toBe(200);
    expect((await call(app, h("2001:db8:0:2::1"))).status).toBe(429);
    expect((await call(app, h("2001:db8:1::1"))).status).toBe(200);
  });

  it.each([
    ["khoá sai", { [INTERNAL_KEY_HEADER]: WRONG_KEY }],
    ["khoá ngắn hơn (khác độ dài)", { [INTERNAL_KEY_HEADER]: "abc" }],
    ["thiếu khoá", {}],
  ])("%s → bỏ qua x-client-ip, đếm theo req.ip (giả header không lách được)", async (_n, extra) => {
    const app = appWith(INTERNAL_KEY);
    expect((await call(app, { ...extra, [CLIENT_IP_HEADER]: "198.51.100.1" })).status).toBe(200);
    expect((await call(app, { ...extra, [CLIENT_IP_HEADER]: "198.51.100.2" })).status).toBe(429);
  });

  it("API chưa cấu hình INTERNAL_API_KEY → không tin x-client-ip dù gửi header khoá", async () => {
    const app = appWith(undefined);
    const h = (ip: string) => ({ [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: ip });
    expect((await call(app, h("198.51.100.1"))).status).toBe(200);
    expect((await call(app, h("198.51.100.2"))).status).toBe(429);
  });

  it.each(["not-an-ip", "999.1.1.1", "1.1.1.1, 2.2.2.2", ""])(
    "x-client-ip không hợp lệ (%j) → dùng req.ip",
    async (badIp) => {
      const app = appWith(INTERNAL_KEY);
      const bad = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: badIp };
      expect((await call(app, bad)).status).toBe(200);
      // Lần 2 không kèm header nào: cùng req.ip nên đã hết lượt
      expect((await call(app)).status).toBe(429);
    },
  );
});

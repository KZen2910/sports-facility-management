import { readFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLOBAL_LIMIT, TOO_MANY_REQUESTS, createRateLimiter } from "../../middlewares/rateLimit";
import type * as GlobalLimitModule from "../../middlewares/rateLimit";
import {
  FORGOT_PASSWORD_LIMIT,
  LOGIN_LIMIT,
  REGISTER_LIMIT,
  RESET_PASSWORD_LIMIT,
} from "./auth.rateLimit";
import type * as RateLimitModule from "./auth.rateLimit";

// App Express riêng với limiter nhỏ, không phụ thuộc giá trị nới khi NODE_ENV=test (TC-120..128).

const appWith = (limiter: express.RequestHandler, trustProxy = 0) => {
  const app = express();
  app.set("trust proxy", trustProxy);
  app.post("/ok", limiter, (_req, res) => {
    res.json({ ok: true });
  });
  // Route giả trả 401 khi ?fail=1, để thử chỉ đếm lần thất bại
  app.post("/login", limiter, (req, res) => {
    res.status(req.query["fail"] ? 401 : 200).json({});
  });
  return app;
};

describe("createRateLimiter với cấu hình đăng nhập / đăng ký", () => {
  it("TC-120: limit 2 → lần 3 nhận 429 đúng định dạng và câu đăng nhập", async () => {
    const app = appWith(createRateLimiter({ ...LOGIN_LIMIT, limit: 2 }));
    expect((await request(app).post("/ok")).status).toBe(200);
    expect((await request(app).post("/ok")).status).toBe(200);
    const third = await request(app).post("/ok");
    expect(third.status).toBe(429);
    expect(third.body).toEqual({
      error: {
        code: TOO_MANY_REQUESTS,
        message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
      },
    });
  });

  it("TC-121: câu thông báo của đăng ký", async () => {
    const app = appWith(createRateLimiter({ ...REGISTER_LIMIT, limit: 2 }));
    await request(app).post("/ok");
    await request(app).post("/ok");
    const third = await request(app).post("/ok");
    expect(third.status).toBe(429);
    expect(third.body.error.message).toBe(
      "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
    );
  });

  it("TC-122: hết khung thời gian thì được gọi lại", async () => {
    const app = appWith(createRateLimiter({ windowMs: 300, limit: 1, message: "x" }));
    expect((await request(app).post("/ok")).status).toBe(200);
    expect((await request(app).post("/ok")).status).toBe(429);
    await new Promise((r) => setTimeout(r, 450));
    expect((await request(app).post("/ok")).status).toBe(200);
  });

  it("TC-127: mỗi limiter đếm riêng", async () => {
    const app = express();
    app.post("/login", createRateLimiter({ ...LOGIN_LIMIT, limit: 1 }), (_q, s) => {
      s.json({});
    });
    app.post("/register", createRateLimiter({ ...REGISTER_LIMIT, limit: 1 }), (_q, s) => {
      s.json({});
    });
    expect((await request(app).post("/login")).status).toBe(200);
    expect((await request(app).post("/login")).status).toBe(429);
    expect((await request(app).post("/register")).status).toBe(200);
  });

  it("TC-128: trust proxy = 0 → đổi X-Forwarded-For không lách được giới hạn", async () => {
    const app = appWith(createRateLimiter({ ...LOGIN_LIMIT, limit: 1 }), 0);
    expect((await request(app).post("/ok").set("X-Forwarded-For", "1.1.1.1")).status).toBe(200);
    expect((await request(app).post("/ok").set("X-Forwarded-For", "2.2.2.2")).status).toBe(429);
  });

  it("Q-QA-08: skipSuccessfulRequests – lần thành công không bị đếm, chạm giới hạn thì chặn cả lần đúng", async () => {
    const app = appWith(
      createRateLimiter({ ...LOGIN_LIMIT, limit: 2, skipSuccessfulRequests: true }),
    );
    // 5 lần đúng liên tiếp không bị chặn
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post("/login")).status).toBe(200);
    }
    // 2 lần sai dùng hết lượt
    expect((await request(app).post("/login?fail=1")).status).toBe(401);
    expect((await request(app).post("/login?fail=1")).status).toBe(401);
    // Lần tiếp theo bị chặn dù đúng (AC-02.7)
    const blocked = await request(app).post("/login");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe(TOO_MANY_REQUESTS);
  });
});

describe("giới hạn chung (TC-130)", () => {
  it("BUG-02: câu 429 đúng câu BA đã chốt (BR-10, Q-QA-12)", () => {
    expect(GLOBAL_LIMIT.message).toBe("Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút");
  });
});

describe("cấu hình limiter (TC-123)", () => {
  it("NODE_ENV=test: nới lên 1000; khung thời gian đúng BR-10", () => {
    expect(LOGIN_LIMIT).toMatchObject({ windowMs: 15 * 60_000, limit: 1000 });
    expect(REGISTER_LIMIT).toMatchObject({ windowMs: 60 * 60_000, limit: 1000 });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("NODE_ENV=development: đăng nhập 10 / 15 phút, đăng ký 5 / giờ", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const mod = await vi.importActual<typeof RateLimitModule>("./auth.rateLimit");
    expect(mod.LOGIN_LIMIT).toMatchObject({ windowMs: 900_000, limit: 10 });
    expect(mod.REGISTER_LIMIT).toMatchObject({ windowMs: 3_600_000, limit: 5 });
    const global = await vi.importActual<typeof GlobalLimitModule>("../../middlewares/rateLimit");
    expect(global.GLOBAL_LIMIT).toMatchObject({ windowMs: 900_000, limit: 300 });
  });

  // forgot-password-otp TC-1046 (BR-07): 5 / 15 phút, nới 1000 khi NODE_ENV=test, KHÔNG bị E2E nới
  it("TC-1046: quên mật khẩu / đặt lại: production 5 / 15 phút; NODE_ENV=test 1000; E2E_RELAX_RATE_LIMIT không nới", async () => {
    expect(FORGOT_PASSWORD_LIMIT).toMatchObject({ windowMs: 900_000, limit: 1000 });
    expect(RESET_PASSWORD_LIMIT).toMatchObject({ windowMs: 900_000, limit: 1000 });
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const mod = await vi.importActual<typeof RateLimitModule>("./auth.rateLimit");
    const expected = { windowMs: 900_000, limit: 5 };
    expect(mod.FORGOT_PASSWORD_LIMIT).toMatchObject(expected);
    expect(mod.RESET_PASSWORD_LIMIT).toMatchObject(expected);
    // Chốt bảo mật: file limiter không dùng relaxedLimit nên E2E_RELAX_RATE_LIMIT không nới được
    expect(
      readFileSync(join(process.cwd(), "src/modules/auth/auth.rateLimit.ts"), "utf8"),
    ).not.toContain("relaxedLimit");
    expect(mod.FORGOT_PASSWORD_LIMIT.message).toBe(
      "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
    );
  });
});

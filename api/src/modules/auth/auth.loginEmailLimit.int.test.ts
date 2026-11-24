import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { TEST_PASSWORD, createUser, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import {
  LOGIN_EMAIL_LIMIT,
  LOGIN_EMAIL_USER_LIMIT,
  createLoginEmailLimiter,
  loginEmailRateKey,
} from "./auth.rateLimit";
import { authRouter, createAuthRouter } from "./auth.routes";

// people L-1 (review bảo mật 2026-11-24): đăng nhập sai 5 lần / 15 phút / EMAIL, bên cạnh giới hạn
// theo IP. Mỗi test dựng router riêng: limiter IP cho qua, limiter email hạn mức production 5.

const pass: RequestHandler = (_req, _res, next) => next();
const loginApp = () => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use(
    "/api/auth",
    createAuthRouter({
      loginLimiter: pass,
      loginEmailLimiter: createLoginEmailLimiter(LOGIN_EMAIL_USER_LIMIT),
    }),
  );
  a.use(errorHandler);
  return a;
};
const login = (a: express.Express, email: string, password: string) =>
  request(a).post("/api/auth/login").send({ email, password });

const TOO_MANY = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
  },
};
const WRONG = "sai-mat-khau-1";

const ids: number[] = [];
const user = async (isActive = true) => {
  const u = await createUser();
  ids.push(u.id);
  if (!isActive) await prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
  return u;
};

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  try {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  } finally {
    await prisma.$disconnect();
  }
});

describe("people L-1: giới hạn đăng nhập sai theo email", () => {
  it("cấu hình: 5 lần / 15 phút (test nới 1000); router thật có limiter theo email", () => {
    expect(LOGIN_EMAIL_USER_LIMIT).toBe(5);
    expect(LOGIN_EMAIL_LIMIT.windowMs).toBe(15 * 60_000);
    const login = (
      authRouter.stack as Array<{ route?: { path: string; stack: Array<{ name: string }> } }>
    ).find((l) => l.route?.path === "/login");
    // limiter IP, validate, limiter email, controller
    expect(login?.route?.stack).toHaveLength(4);
  });

  it("5 lần sai → lần 6 (kể cả mật khẩu đúng) 429; email khác cùng IP không bị ảnh hưởng", async () => {
    const a = loginApp();
    const u = await user();
    const other = await user();
    for (let i = 0; i < 5; i++) expect((await login(a, u.email, WRONG)).status).toBe(401);
    const blocked = await login(a, u.email, TEST_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY);
    expect(blocked.headers["cache-control"]).toBe("no-store");
    expect(blocked.headers["set-cookie"]).toBeUndefined();
    expect((await login(a, other.email, TEST_PASSWORD)).status).toBe(200);
  });

  it("email không tồn tại cũng đếm, cùng câu 429 (không dò được email đã đăng ký)", async () => {
    const a = loginApp();
    const ghost = uniqueEmail("ghost");
    for (let i = 0; i < 5; i++) expect((await login(a, ghost, WRONG)).status).toBe(401);
    const res = await login(a, ghost, WRONG);
    expect(res.status).toBe(429);
    expect(res.body).toEqual(TOO_MANY);
  });

  it("chuẩn hoá email: hoa thường, khoảng trắng chung một bộ đếm", async () => {
    const a = loginApp();
    const u = await user();
    const variants = [
      u.email,
      u.email.toUpperCase(),
      `  ${u.email} `,
      u.email,
      u.email.toUpperCase(),
    ];
    for (const e of variants) expect((await login(a, e, WRONG)).status).toBe(401);
    expect((await login(a, u.email, TEST_PASSWORD)).status).toBe(429);
  });

  it("403 ACCOUNT_DISABLED bị đếm", async () => {
    const a = loginApp();
    const kn = await user(false);
    for (let i = 0; i < 5; i++) {
      const res = await login(a, kn.email, TEST_PASSWORD);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
    }
    expect((await login(a, kn.email, TEST_PASSWORD)).status).toBe(429);
  });

  it("đăng nhập đúng không đếm nhưng không reset: 4 sai + 1 đúng + 1 sai → lần sau 429", async () => {
    const a = loginApp();
    const u = await user();
    for (let i = 0; i < 4; i++) expect((await login(a, u.email, WRONG)).status).toBe(401);
    expect((await login(a, u.email, TEST_PASSWORD)).status).toBe(200);
    expect((await login(a, u.email, WRONG)).status).toBe(401);
    expect((await login(a, u.email, TEST_PASSWORD)).status).toBe(429);
  });

  it("400 (thiếu mật khẩu) không đếm", async () => {
    const a = loginApp();
    const u = await user();
    for (let i = 0; i < 6; i++) {
      const res = await request(a).post("/api/auth/login").send({ email: u.email });
      expect(res.status).toBe(400);
    }
    expect((await login(a, u.email, TEST_PASSWORD)).status).toBe(200);
  });

  it("10 lần sai gửi song song → tối đa 5 lần tới bước kiểm mật khẩu", async () => {
    const a = loginApp();
    const u = await user();
    const res = await Promise.all(Array.from({ length: 10 }, () => login(a, u.email, WRONG)));
    const statuses = res.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
  });

  it("loginEmailRateKey: chuẩn hoá; không có email chuỗi → về theo IP", () => {
    const req = (body: unknown) => ({ body, ip: "1.2.3.4", headers: {} }) as express.Request;
    expect(loginEmailRateKey(req({ email: " A@B.vn " }))).toBe("login-email:a@b.vn");
    expect(loginEmailRateKey(req({ email: 1 }))).not.toMatch(/^login-email:/);
    expect(loginEmailRateKey(req(undefined))).not.toMatch(/^login-email:/);
  });
});

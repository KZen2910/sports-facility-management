import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env";

// Giới hạn số lần gọi theo IP (BR-10). Vượt giới hạn → 429 cùng định dạng lỗi chung.
// Khi NODE_ENV=test nới lên 1000 để test tự động không bị chặn; test 429 dùng
// createAuthLimiter với limit nhỏ trên một app riêng.

type AuthLimiterOptions = {
  windowMs: number;
  limit: number;
  message: string;
  // true: chỉ đếm request thất bại (status >= 400), lần thành công không bị tính
  skipSuccessfulRequests?: boolean;
};

export const TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS";

export const createAuthLimiter = ({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
}: AuthLimiterOptions): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({ error: { code: TOO_MANY_REQUESTS, message } });
    },
  });

const isTest = env.NODE_ENV === "test";
const TEST_LIMIT = 1000;

export const LOGIN_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? TEST_LIMIT : 10,
  message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
} as const;

export const REGISTER_LIMIT = {
  windowMs: 60 * 60_000,
  limit: isTest ? TEST_LIMIT : 5,
  message: "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
} as const;

export const GLOBAL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? 100_000 : 300,
  message: "Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau ít phút",
} as const;

// Đăng nhập: chỉ đếm lần sai (Q-QA-08), nên nhiều người chung wifi đăng nhập đúng không chặn nhau.
// Khi đã chạm giới hạn thì từ chối cả lần nhập đúng (AC-02.7).
export const loginLimiter = createAuthLimiter({ ...LOGIN_LIMIT, skipSuccessfulRequests: true });

export const registerLimiter = createAuthLimiter(REGISTER_LIMIT);

// Giới hạn chung cho mọi route /api (300 request / 15 phút / IP).
export const globalLimiter = createAuthLimiter(GLOBAL_LIMIT);

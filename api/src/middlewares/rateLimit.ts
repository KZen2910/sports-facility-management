import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

// Giới hạn số request theo IP. Vượt giới hạn → 429 cùng định dạng lỗi chung
// { error: { code: "TOO_MANY_REQUESTS", message } }.

type RateLimiterOptions = {
  windowMs: number;
  limit: number;
  message: string;
  // true: chỉ đếm request thất bại (status >= 400), lần thành công không bị tính
  skipSuccessfulRequests?: boolean;
};

export const TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS";

export const createRateLimiter = ({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
}: RateLimiterOptions): RequestHandler =>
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

// Giới hạn chung cho mọi route /api: 300 request / 15 phút / IP (nới khi NODE_ENV=test).
export const GLOBAL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 100_000 : 300,
  message: "Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau ít phút",
} as const;

export const globalLimiter = createRateLimiter(GLOBAL_LIMIT);

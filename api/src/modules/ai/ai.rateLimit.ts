import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { accountKey, isSharedAccountCached } from "../chat/chat.shared";
import { AI_MINUTE_WINDOW_MS, AI_PER_MINUTE } from "./ai.config";

// Vãng lai: IPv6 gom theo /48 như lưới giờ trống (một dải /48 không nhân hạn mức và ngân sách vãng lai).
export const AI_GUEST_IPV6_SUBNET = 48;
export const aiGuestKey = (req: Request): string =>
  clientKey(req, env.INTERNAL_API_KEY, AI_GUEST_IPV6_SUBNET);

// Khoá đếm của một người dùng AI (dùng cho cả lượt ngày và bộ đếm phút): khách đăng nhập theo tài
// khoản (`user:<id>`; tài khoản demo dùng chung thêm IP, `user:<id>:<ip>`), vãng lai theo IP thật
// (aiGuestKey = clientKey /48, chỉ tin x-client-ip khi có khoá nội bộ đúng, KHÔNG tin x-forwarded-for tự khai).
export const aiUserKey = (req: Request, guestKey: (req: Request) => string = aiGuestKey): string =>
  req.user ? accountKey(req.user.id, isSharedAccountCached(req.user.id), req) : guestKey(req);

// 5 câu / phút / người (BR-09). Đếm MỌI request kể cả request lỗi (400, 503): đây là chốt chống spam.
// NODE_ENV=test nới hạn mức; test 429 dựng router với limiter nhỏ. E2E nới qua relaxedLimit.
const TEST_LIMIT = 100_000;

export const AI_MINUTE_LIMIT = {
  windowMs: AI_MINUTE_WINDOW_MS,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(AI_PER_MINUTE),
  message: "Bạn hỏi nhanh quá, đợi một chút rồi hỏi tiếp nhé",
} as const;

export const createAiMinuteLimiter = (
  limit: number = AI_MINUTE_LIMIT.limit,
  guestKey: (req: Request) => string = aiGuestKey,
): RequestHandler =>
  createRateLimiter({
    ...AI_MINUTE_LIMIT,
    limit,
    keyGenerator: (req) => `ai-minute:${aiUserKey(req, guestKey)}`,
  });

export const aiMinuteLimiter = createAiMinuteLimiter();

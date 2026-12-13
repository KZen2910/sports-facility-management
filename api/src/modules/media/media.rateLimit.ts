import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { MEDIA_MESSAGES } from "./media.messages";

// 30 lần / 15 phút / TÀI KHOẢN (BR-08), đếm mọi kết quả kể cả lỗi. Gắn SAU requireAuth / requireRole /
// demoGuard / requireMediaEnabled nên 401 / 403 / demo / 503 không tốn lượt. NODE_ENV=test → 1000;
// test 429 dựng router với limiter nhỏ (createAdminMediaRouter).
const TEST_LIMIT = 1000;

export const MEDIA_RATE_LIMIT = {
  windowMs: MEDIA_LIMITS.windowMs,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(MEDIA_LIMITS.userLimit),
  message: MEDIA_MESSAGES.tooManyRequests,
} as const;

export const mediaRateKey = (req: Request): string =>
  req.user ? `media-upload:user:${req.user.id}` : clientKey(req);

export const createMediaLimiter = (
  limit: number = MEDIA_RATE_LIMIT.limit,
  windowMs = MEDIA_RATE_LIMIT.windowMs,
) => createRateLimiter({ ...MEDIA_RATE_LIMIT, limit, windowMs, keyGenerator: mediaRateKey });

export const mediaLimiter = createMediaLimiter();

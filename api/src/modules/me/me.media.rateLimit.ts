import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { MEDIA_MESSAGES } from "../media/media.messages";

// Ảnh hồ sơ (account-tabs design 2.4 [Q11]): 10 lần / 15 phút / TÀI KHOẢN, MỘT bộ đếm chung cho avatar
// và ảnh bìa, đếm mọi kết quả. Khoá `profile-media:user:<id>` riêng với `media-upload:user:<id>` của
// ảnh cụm sân. Đặt SAU requireAuth / requireRole / demoGuard / requireMediaEnabled nên 401 / 403 / demo
// / 503 không tốn lượt. NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ.
const TEST_LIMIT = 1000;
export const PROFILE_MEDIA_USER_LIMIT = 10;

export const PROFILE_MEDIA_RATE_LIMIT = {
  windowMs: MEDIA_LIMITS.windowMs,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(PROFILE_MEDIA_USER_LIMIT),
  message: MEDIA_MESSAGES.tooManyRequests,
} as const;

export const profileMediaRateKey = (req: Request): string =>
  req.user ? `profile-media:user:${req.user.id}` : clientKey(req);

export const createProfileMediaLimiter = (
  limit: number = PROFILE_MEDIA_RATE_LIMIT.limit,
  windowMs = PROFILE_MEDIA_RATE_LIMIT.windowMs,
) =>
  createRateLimiter({
    ...PROFILE_MEDIA_RATE_LIMIT,
    limit,
    windowMs,
    keyGenerator: profileMediaRateKey,
  });

export const profileMediaLimiter = createProfileMediaLimiter();

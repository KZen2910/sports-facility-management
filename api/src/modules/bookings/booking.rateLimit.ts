import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit riêng cho POST /api/bookings (design booking 2.3, Q6, TL-8): 20 request / 15 phút /
// TÀI KHOẢN, đếm mọi request (cả thất bại). Đặt SAU requireAuth + requireRole nên luôn có req.user;
// nhiều khách chung một IP (wifi quán) không chặn nhau, một khách đổi IP vẫn bị đếm chung.
// Khi NODE_ENV=test nới lên 1000; test 429 dựng limiter riêng với limit nhỏ (như auth).

const TEST_LIMIT = 1000;

export const BOOKING_USER_LIMIT = 20;

export const BOOKING_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(BOOKING_USER_LIMIT),
  message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
} as const;

// Khoá đếm theo tài khoản. Không có req.user (limiter bị gắn nhầm trước requireAuth) → về theo IP.
export const bookingRateKey = (req: Request): string =>
  req.user ? `user:${req.user.id}` : clientKey(req);

export const bookingLimiter = createRateLimiter({ ...BOOKING_LIMIT, keyGenerator: bookingRateKey });

import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit riêng cho GET /api/recurring-bookings/preview (review bảo mật T-1, design 2.3):
// 120 request / 15 phút / TÀI KHOẢN. Mỗi lần xem trước chạy tới 3 câu đọc (sân, giá, khoảng bao
// ~12 tuần của một sân) nên chỉ dựa vào mức chung theo IP là quá rộng với khách đã đăng nhập.
// KHÔNG dùng chung bookingLimiter: web gọi xem trước mỗi khi đổi giờ / số tuần (debounce 200 ms),
// dùng chung thì vài phút chọn giờ là hết lượt đặt sân.
// Đặt SAU requireAuth + requireRole nên luôn có req.user; không có (gắn nhầm) → về theo IP. Tiền tố
// riêng để không chung bộ đếm với bookingLimiter ("user:<id>") nếu sau này dùng chung store.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createRecurringRouter({ previewLimiter })).

const TEST_LIMIT = 1000;
export const RECURRING_PREVIEW_USER_LIMIT = 120;

export const RECURRING_PREVIEW_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(RECURRING_PREVIEW_USER_LIMIT),
  message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
} as const;

export const recurringPreviewRateKey = (req: Request): string =>
  req.user ? `recurring-preview:user:${req.user.id}` : clientKey(req);

export const createRecurringPreviewLimiter = (limit: number = RECURRING_PREVIEW_LIMIT.limit) =>
  createRateLimiter({ ...RECURRING_PREVIEW_LIMIT, limit, keyGenerator: recurringPreviewRateKey });

export const recurringPreviewLimiter = createRecurringPreviewLimiter();

import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit của GET /api/quick-search theo TÀI KHOẢN (design ux-power 2.10, 2.11): 60 / phút.
// Đặt SAU requireRole (khách 403 không tiêu lượt). Web debounce 250 ms nên một người gõ bình thường
// chỉ vài lượt / phút. Chống lạm dụng tài nguyên (LIKE trên users) chứ không phải chống dò mật khẩu,
// nên nới theo relaxedLimit khi E2E_RELAX_RATE_LIMIT (E2E dùng chung tài khoản), như staff.rateLimit.ts.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createQuickSearchRouter({ limiter })).

export const QUICK_SEARCH_USER_LIMIT = 60;

export const QUICK_SEARCH_LIMIT = {
  windowMs: 60_000,
  limit: env.NODE_ENV === "test" ? 1000 : relaxedLimit(QUICK_SEARCH_USER_LIMIT),
  message: "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút",
} as const;

// Tiền tố riêng để không chung bộ đếm với limiter khác
export const quickSearchRateKey = (req: Request): string =>
  req.user ? `quick-search:user:${req.user.id}` : clientKey(req);

export const createQuickSearchLimiter = (limit: number = QUICK_SEARCH_LIMIT.limit) =>
  createRateLimiter({ ...QUICK_SEARCH_LIMIT, limit, keyGenerator: quickSearchRateKey });

export const quickSearchLimiter = createQuickSearchLimiter();

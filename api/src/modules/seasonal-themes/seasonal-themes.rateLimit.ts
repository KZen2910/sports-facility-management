import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Bộ đếm ghi của PUT /api/admin/seasonal-themes/:themeId: 30 lần / 15 phút / TÀI KHOẢN, đếm mọi kết
// quả (kể cả 4xx). Gắn sau requireAuth + requireRole + demoGuard, TRƯỚC validate. Lưu trong bộ nhớ.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ.
export const SEASONAL_WRITE_USER_LIMIT = 30;
const TEST_LIMIT = 1000;
export const SEASONAL_WRITE_MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút";

export const seasonalWriteRateKey = (req: Request): string =>
  req.user ? `seasonal-themes:user:${req.user.id}` : clientKey(req);

export const createSeasonalWriteLimiter = (
  limit: number = env.NODE_ENV === "test" ? TEST_LIMIT : SEASONAL_WRITE_USER_LIMIT,
) =>
  createRateLimiter({
    windowMs: 15 * 60_000,
    limit,
    message: SEASONAL_WRITE_MESSAGE,
    keyGenerator: seasonalWriteRateKey,
  });

export const seasonalWriteLimiter = createSeasonalWriteLimiter();

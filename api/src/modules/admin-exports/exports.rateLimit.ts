import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { EXPORT_MESSAGES } from "./exports.schema";

// Rate limit xuất Excel (design excel-export 2.2, BR-08): 10 lần / 15 phút / TÀI KHOẢN. Gắn SAU
// requireAuth + requireRole(ADMIN) (khách / nhân viên nhận 403, không tốn lượt của ai), TRƯỚC khoá
// "đang tạo" và validate: mọi kết quả (200 / 4xx) đều tiêu một lượt. Vẫn tính chung mức 300 / 15
// phút / IP của app. Lưu trong bộ nhớ như các limiter khác ở bản 1.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createAdminExportRouter). Có nới theo
// E2E_RELAX_RATE_LIMIT (×50): đây là limiter chống tốn tài nguyên, không phải chốt bảo mật (TL-6).

export const EXPORT_USER_LIMIT = 10;
const TEST_LIMIT = 1000;

export const EXPORT_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(EXPORT_USER_LIMIT),
  message: EXPORT_MESSAGES.tooManyRequests,
} as const;

export const exportRateKey = (req: Request): string =>
  req.user ? `excel-export:user:${req.user.id}` : clientKey(req);

export const createExportLimiter = (
  limit: number = EXPORT_LIMIT.limit,
  windowMs = EXPORT_LIMIT.windowMs,
) => createRateLimiter({ ...EXPORT_LIMIT, limit, windowMs, keyGenerator: exportRateKey });

export const exportLimiter = createExportLimiter();

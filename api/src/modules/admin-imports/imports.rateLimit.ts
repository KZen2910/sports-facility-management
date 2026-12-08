import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { IMPORT_LIMITS, IMPORT_MESSAGES } from "./imports.messages";

// Rate limit nhập Excel (design excel-import 3.1): 20 lần / 15 phút / TÀI KHOẢN, MỘT bộ đếm chung cho
// xem trước + xác nhận, đếm mọi kết quả. Gắn SAU requireAuth + requireRole(ADMIN) (khách / nhân viên
// nhận 403, không tốn lượt). Vẫn tính chung mức 300 / 15 phút / IP của app. Lưu trong bộ nhớ.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createAdminImportRouter). Có nới theo
// E2E_RELAX_RATE_LIMIT (TL-7): chống tốn tài nguyên, không phải chốt bảo mật.

const TEST_LIMIT = 1000;

export const IMPORT_LIMIT = {
  windowMs: IMPORT_LIMITS.windowMs,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(IMPORT_LIMITS.userLimit),
  message: IMPORT_MESSAGES.tooManyRequests,
} as const;

export const importRateKey = (req: Request): string =>
  req.user ? `excel-import:user:${req.user.id}` : clientKey(req);

export const createImportLimiter = (
  limit: number = IMPORT_LIMIT.limit,
  windowMs = IMPORT_LIMIT.windowMs,
) => createRateLimiter({ ...IMPORT_LIMIT, limit, windowMs, keyGenerator: importRateKey });

export const importLimiter = createImportLimiter();

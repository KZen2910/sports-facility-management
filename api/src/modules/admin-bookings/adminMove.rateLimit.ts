import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit riêng cho dời đơn và hoàn tác (design admin-calendar-dnd 2.10, BR-14, Q14): 60 lần / 15
// phút / TÀI KHOẢN, MỘT bộ đếm chung cho POST /api/admin/bookings/:id/move và .../move/undo, đếm
// riêng với bộ đếm huỷ hộ (30 / 15 phút). Gắn SAU requireAuth + requireRole(ADMIN) nên luôn có
// req.user (khách hàng bị 403 trước, không tốn lượt của ai), TRƯỚC validate: request sai dữ liệu
// cũng bị đếm (Q-QA-1). Đếm mọi kết quả (200 / 4xx). GET move-options không qua limiter này.
// Lưu trong bộ nhớ (như các limiter khác ở bản 1). NODE_ENV=test → 1000; test 429 dựng router với
// limiter nhỏ (createAdminBookingRouters).

const TEST_LIMIT = 1000;
export const ADMIN_MOVE_USER_LIMIT = 60;

export const ADMIN_MOVE_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : ADMIN_MOVE_USER_LIMIT,
  message: "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
} as const;

export const adminMoveRateKey = (req: Request): string =>
  req.user ? `admin-move:user:${req.user.id}` : clientKey(req);

export const createAdminMoveLimiter = (limit: number = ADMIN_MOVE_LIMIT.limit) =>
  createRateLimiter({ ...ADMIN_MOVE_LIMIT, limit, keyGenerator: adminMoveRateKey });

export const adminMoveLimiter = createAdminMoveLimiter();

import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit riêng cho 2 route huỷ hộ (review bảo mật TB-1, chủ dự án duyệt 2026-11-23):
// 30 lần / 15 phút / TÀI KHOẢN, MỘT bộ đếm chung cho POST /api/admin/bookings/:id/cancel và
// POST /api/admin/recurring-bookings/:id/cancel. Mục đích: tài khoản Quản lý (nhất là tài khoản demo
// có mật khẩu công khai) không huỷ hàng loạt bằng script. 30 / 15 phút dư cho thao tác tay.
// Gắn SAU requireAuth + requireRole(ADMIN) nên luôn có req.user (khách hàng bị 403 trước, không tốn
// lượt của ai), TRƯỚC validate: request sai dữ liệu cũng bị đếm. Đếm mọi kết quả (200 / 4xx).
// Lưu trong bộ nhớ (khởi động lại API là reset), như các limiter khác ở bản 1.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createAdminBookingRouters).

const TEST_LIMIT = 1000;
export const ADMIN_CANCEL_USER_LIMIT = 30;

export const ADMIN_CANCEL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : ADMIN_CANCEL_USER_LIMIT,
  message: "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
} as const;

// Tiền tố riêng để không chung bộ đếm với limiter khác nếu sau này dùng chung store
export const adminCancelRateKey = (req: Request): string =>
  req.user ? `admin-cancel:user:${req.user.id}` : clientKey(req);

export const createAdminCancelLimiter = (limit: number = ADMIN_CANCEL_LIMIT.limit) =>
  createRateLimiter({ ...ADMIN_CANCEL_LIMIT, limit, keyGenerator: adminCancelRateKey });

export const adminCancelLimiter = createAdminCancelLimiter();

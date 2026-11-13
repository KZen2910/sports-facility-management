import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./me.controller";
import { passwordLimiter as defaultPasswordLimiter } from "./me.rateLimit";
import {
  bookingIdParamSchema,
  changePasswordSchema,
  myBookingsQuerySchema,
  updateProfileSchema,
} from "./me.schema";

// /api/me – dữ liệu của người đang đăng nhập (design my-account 2.8).
// Nhận limiter làm tham số để test 429 dựng router với limiter nhỏ (TC-070..TC-073).
export const createMeRouter = ({
  passwordLimiter = defaultPasswordLimiter,
}: { passwordLimiter?: RequestHandler } = {}) => {
  const router = Router();

  // noStore ĐẦU TIÊN: mọi response (kể cả 401 / 403 / 400) không được cache (TC-001, TC-017).
  // requireAuth cho mọi route con.
  router.use(noStore, requireAuth);

  // Đơn của tôi: chỉ khách hàng. Kiểm vai trò TRƯỚC validate (TC-002, TC-021: không lộ schema
  // cho người không có quyền).
  router.get(
    "/bookings",
    requireRole(Role.CUSTOMER),
    validate(myBookingsQuerySchema, "query"),
    controller.listMyBookings,
  );
  router.post(
    "/bookings/:id/cancel",
    requireRole(Role.CUSTOMER),
    validate(bookingIdParamSchema, "params"),
    controller.cancelMyBooking,
  );

  // Hồ sơ: mọi vai trò [Q14]
  router.patch("/", validate(updateProfileSchema), controller.updateProfile);
  // Limiter TRƯỚC validate nhưng chỉ đếm 422 (sai mật khẩu hiện tại), nên 400 không bị tính
  router.post(
    "/password",
    passwordLimiter,
    validate(changePasswordSchema),
    controller.changePassword,
  );

  return router;
};

export const meRouter = createMeRouter();

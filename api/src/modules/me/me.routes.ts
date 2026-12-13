import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { undoEventBodySchema } from "../bookings/booking.undo.schema";
import * as controller from "./me.controller";
import { createDemoCheck } from "../../lib/demoGuard";
import { createDemoReadonlyGuard } from "./me.demo";
import {
  customerCancelLimiter as defaultCancelLimiter,
  notificationPrefsLimiter as defaultNotificationPrefsLimiter,
  passwordLimiter as defaultPasswordLimiter,
  sessionRevokeLimiter as defaultSessionRevokeLimiter,
} from "./me.rateLimit";
import {
  bookingIdParamSchema,
  changePasswordSchema,
  recurringIdParamSchema,
  myBookingsQuerySchema,
  sessionIdParamSchema,
  updateNotificationPrefSchema,
  updateProfileSchema,
} from "./me.schema";

const DEMO_BLOCKED_MESSAGE = "Tài khoản demo không được thực hiện thao tác này";

// /api/me – dữ liệu của người đang đăng nhập (design my-account 2.8).
// Nhận limiter và danh sách email demo làm tham số để test dựng router riêng (TC-070..TC-073, M1).
export const createMeRouter = ({
  passwordLimiter = defaultPasswordLimiter,
  cancelLimiter = defaultCancelLimiter,
  notificationPrefsLimiter = defaultNotificationPrefsLimiter,
  sessionRevokeLimiter = defaultSessionRevokeLimiter,
  demoReadonlyEmails = env.DEMO_READONLY_EMAILS,
}: {
  passwordLimiter?: RequestHandler;
  cancelLimiter?: RequestHandler;
  notificationPrefsLimiter?: RequestHandler;
  sessionRevokeLimiter?: RequestHandler;
  demoReadonlyEmails?: readonly string[];
} = {}) => {
  const router = Router();
  const demoReadonly = createDemoReadonlyGuard(demoReadonlyEmails);
  // Câu chung cho các route mới của account-tabs (tuỳ chọn email, thu hồi phiên)
  const demoBlocked = createDemoReadonlyGuard(demoReadonlyEmails, DEMO_BLOCKED_MESSAGE);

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
    cancelLimiter,
    validate(bookingIdParamSchema, "params"),
    controller.cancelMyBooking,
  );
  // Hoàn tác huỷ (ux-power, TL-6): CHUNG bộ đếm cancelLimiter với huỷ (20 / 15 phút / tài khoản, M-1)
  router.post(
    "/bookings/:id/cancel/undo",
    requireRole(Role.CUSTOMER),
    cancelLimiter,
    validate(bookingIdParamSchema, "params"),
    validate(undoEventBodySchema),
    controller.undoCancelMyBooking,
  );
  router.get(
    "/bookings/:id/check-in-code",
    requireRole(Role.CUSTOMER),
    validate(bookingIdParamSchema, "params"),
    controller.getMyCheckInCode,
  );

  // Chuỗi định kỳ của tôi (design recurring-booking 2.6, 2.7): chỉ khách hàng, vai trò trước validate.
  // Huỷ chuỗi không đọc body, chỉ rate limit chung theo IP.
  router.get(
    "/recurring-bookings/:id",
    requireRole(Role.CUSTOMER),
    validate(recurringIdParamSchema, "params"),
    controller.getMyRecurring,
  );
  router.post(
    "/recurring-bookings/:id/cancel",
    requireRole(Role.CUSTOMER),
    validate(recurringIdParamSchema, "params"),
    controller.cancelMyRecurring,
  );

  // Tuỳ chọn email (account-tabs 9.2): chỉ khách [Q17]; demo xem được, không ghi [Q18]. Vai trò và demo
  // TRƯỚC limiter và validate: 403 không tốn lượt.
  router.get(
    "/notification-preferences",
    requireRole(Role.CUSTOMER),
    controller.getNotificationPrefs,
  );
  router.patch(
    "/notification-preferences",
    requireRole(Role.CUSTOMER),
    demoBlocked,
    notificationPrefsLimiter,
    validate(updateNotificationPrefSchema),
    controller.updateNotificationPref,
  );

  // Phiên đăng nhập (account-tabs 9.2.3, 9.2.4): mọi vai trò. Demo chỉ xem phiên của mình, không thu hồi
  // [Q18]; demo guard TRƯỚC limiter và validate (403 không tốn lượt). Không đọc body.
  router.get("/sessions", controller.listSessions(createDemoCheck(demoReadonlyEmails)));
  router.delete(
    "/sessions/:id",
    demoBlocked,
    sessionRevokeLimiter,
    validate(sessionIdParamSchema, "params"),
    controller.revokeSession,
  );
  router.delete("/sessions", demoBlocked, sessionRevokeLimiter, controller.revokeOtherSessions);

  // Hồ sơ: mọi vai trò [Q14]. Tài khoản demo chỉ đọc → 403 trước validate (M1).
  router.patch("/", demoReadonly, validate(updateProfileSchema), controller.updateProfile);
  // demoReadonly TRƯỚC limiter: 403 không bao giờ bị đếm, không chạy bcrypt (M1).
  // Limiter TRƯỚC validate nhưng chỉ đếm 422 (sai mật khẩu hiện tại), nên 400 không bị tính
  router.post(
    "/password",
    demoReadonly,
    passwordLimiter,
    validate(changePasswordSchema),
    controller.changePassword,
  );

  return router;
};

export const meRouter = createMeRouter();

import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { undoEventBodySchema } from "../bookings/booking.undo.schema";
import * as controller from "./adminBookings.controller";
import { adminCancelLimiter as defaultCancelLimiter } from "./adminBookings.rateLimit";
import { adminMoveLimiter as defaultMoveLimiter } from "./adminMove.rateLimit";
import { moveBodySchema, moveOptionsQuerySchema, undoBodySchema } from "./adminMove.schema";
import {
  adminBookingsQuerySchema,
  calendarQuerySchema,
  cancelBodySchema,
  idParamSchema,
} from "./adminBookings.schema";

// Quản lý đơn và lịch tổng (design admin-bookings 2.9). Ba router, mỗi router:
//   noStore ĐẦU TIÊN (mọi response kể cả 401 / 403 / 400 không được cache: có SĐT, email khách)
//   → requireAuth → requireRole(ADMIN) TRƯỚC validate (không lộ schema cho người không có quyền).
// Nhân viên KHÔNG dùng các API này (BR-01). Rate limit chung 300 / 15 phút / IP (BR-14) cộng
// cancelLimiter 30 / 15 phút / tài khoản cho 2 route huỷ hộ (TB-1, adminBookings.rateLimit.ts).
// Tài khoản Quản lý demo (isDemoAccount: DEMO_READONLY_EMAILS + Quản lý seed – people H-1): không
// chặn ở router; service che liên hệ khách thật (C-1) và chỉ cho huỷ hộ đơn / chuỗi của tài khoản
// seed (TB-1) – thay một phần Q18 / TL-14.
const adminOnly = () => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  return router;
};

// Nhận limiter làm tham số để test 429 dựng router với limiter nhỏ. Hai route huỷ dùng CHUNG một
// instance limiter (một bộ đếm / tài khoản cho cả huỷ một đơn và huỷ chuỗi).
export const createAdminBookingRouters = ({
  cancelLimiter = defaultCancelLimiter,
  moveLimiter = defaultMoveLimiter,
}: { cancelLimiter?: RequestHandler; moveLimiter?: RequestHandler } = {}) => {
  // /api/admin/bookings
  const bookings = adminOnly();
  bookings.get("/", validate(adminBookingsQuerySchema, "query"), controller.list);
  bookings.get("/:id", validate(idParamSchema, "params"), controller.detail);
  bookings.post(
    "/:id/cancel",
    cancelLimiter,
    validate(idParamSchema, "params"),
    validate(cancelBodySchema),
    controller.cancel,
  );
  // Hoàn tác huỷ hộ (ux-power): CHUNG bộ đếm cancelLimiter với huỷ (BR-17), TRƯỚC validate
  bookings.post(
    "/:id/cancel/undo",
    cancelLimiter,
    validate(idParamSchema, "params"),
    validate(undoEventBodySchema),
    controller.undoCancel,
  );
  // Dời đơn (admin-calendar-dnd): move + undo CHUNG một moveLimiter, trước validate (Q-QA-1);
  // move-options chỉ chịu limiter chung 300 / 15 phút / IP
  bookings.get(
    "/:id/move-options",
    validate(idParamSchema, "params"),
    validate(moveOptionsQuerySchema, "query"),
    controller.moveOptions,
  );
  bookings.post(
    "/:id/move",
    moveLimiter,
    validate(idParamSchema, "params"),
    validate(moveBodySchema),
    controller.move,
  );
  bookings.post(
    "/:id/move/undo",
    moveLimiter,
    validate(idParamSchema, "params"),
    validate(undoBodySchema),
    controller.undoMove,
  );

  // /api/admin/recurring-bookings
  const recurring = adminOnly();
  recurring.post(
    "/:id/cancel",
    cancelLimiter,
    validate(idParamSchema, "params"),
    validate(cancelBodySchema),
    controller.cancelSeries,
  );

  // /api/admin/calendar
  const calendar = adminOnly();
  calendar.get("/", validate(calendarQuerySchema, "query"), controller.calendar);

  return { bookings, recurring, calendar };
};

const routers = createAdminBookingRouters();
export const adminBookingRouter = routers.bookings;
export const adminRecurringRouter = routers.recurring;
export const adminCalendarRouter = routers.calendar;

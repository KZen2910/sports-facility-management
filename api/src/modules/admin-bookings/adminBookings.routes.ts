import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./adminBookings.controller";
import {
  adminBookingsQuerySchema,
  calendarQuerySchema,
  cancelBodySchema,
  idParamSchema,
} from "./adminBookings.schema";

// Quản lý đơn và lịch tổng (design admin-bookings 2.9). Ba router, mỗi router:
//   noStore ĐẦU TIÊN (mọi response kể cả 401 / 403 / 400 không được cache: có SĐT, email khách)
//   → requireAuth → requireRole(ADMIN) TRƯỚC validate (không lộ schema cho người không có quyền).
// Nhân viên KHÔNG dùng các API này (BR-01). Chỉ rate limit chung 300 / 15 phút / IP (BR-14).
// Tài khoản Quản lý demo được huỷ hộ (Q18, TL-14): không có guard DEMO_READONLY_EMAILS.
const adminOnly = () => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  return router;
};

// /api/admin/bookings
export const adminBookingRouter = adminOnly();
adminBookingRouter.get("/", validate(adminBookingsQuerySchema, "query"), controller.list);
adminBookingRouter.get("/:id", validate(idParamSchema, "params"), controller.detail);
adminBookingRouter.post(
  "/:id/cancel",
  validate(idParamSchema, "params"),
  validate(cancelBodySchema),
  controller.cancel,
);

// /api/admin/recurring-bookings
export const adminRecurringRouter = adminOnly();
adminRecurringRouter.post(
  "/:id/cancel",
  validate(idParamSchema, "params"),
  validate(cancelBodySchema),
  controller.cancelSeries,
);

// /api/admin/calendar
export const adminCalendarRouter = adminOnly();
adminCalendarRouter.get("/", validate(calendarQuerySchema, "query"), controller.calendar);

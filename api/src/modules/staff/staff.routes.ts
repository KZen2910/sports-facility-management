import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { undoEventBodySchema } from "../bookings/booking.undo.schema";
import { verifyCheckInCodeSchema } from "../check-in-codes/checkInCode.schema";
import * as controller from "./staff.controller";
import {
  staffCheckInLimiter as defaultCheckInLimiter,
  staffLimiter as defaultLimiter,
} from "./staff.rateLimit";
import { checkInParamSchema, staffScheduleParamSchema } from "./staff.schema";

// /api/staff – lịch sân hôm nay và check-in (design staff-schedule 2). noStore ĐẦU TIÊN: mọi
// response (kể cả 401 / 403 / 400 / 404 / 429) không được cache. Vai trò kiểm TRƯỚC validate (không
// lộ schema cho khách hàng). Cụm được gán kiểm ở service, đọc DB mỗi request (ADR-0011).
// Rate limit theo tài khoản (T1, staff.rateLimit.ts); request có phiên hợp lệ đếm vào trần IP riêng
// 1500 / 15 phút thay mức chung 300 (app.ts). Nhận limiter làm tham số để test dựng router với limiter nhỏ.
// - limiter: 300 / 15 phút / tài khoản, TRƯỚC requireAuth (khoá từ JWT đã kiểm chữ ký) để cả
//   phiên đã thu hồi và khách hàng (403) cũng bị đếm.
// - checkInLimiter: 60 / phút / tài khoản, sau kiểm vai trò, TRƯỚC validate (id sai cũng bị đếm).
export const createStaffRouter = ({
  limiter = defaultLimiter,
  checkInLimiter = defaultCheckInLimiter,
}: { limiter?: RequestHandler; checkInLimiter?: RequestHandler } = {}) => {
  const router = Router();
  router.use(noStore, limiter, requireAuth, requireRole(Role.STAFF, Role.ADMIN));

  router.get("/venues", controller.listVenues);
  router.get(
    "/venues/:slug/schedule",
    validate(staffScheduleParamSchema, "params"),
    controller.getSchedule,
  );
  router.post(
    "/bookings/:id/check-in",
    checkInLimiter,
    validate(checkInParamSchema, "params"),
    controller.checkIn,
  );

  // Hoàn tác check-in (ux-power): CHUNG checkInLimiter (60 / phút / tài khoản), TRƯỚC validate
  router.post(
    "/bookings/:id/check-in/undo",
    checkInLimiter,
    validate(checkInParamSchema, "params"),
    validate(undoEventBodySchema),
    controller.undoCheckIn,
  );

  // Xác minh mã QR (ADR-0015): chung checkInLimiter với check-in để không dò chữ ký hàng loạt
  router.post(
    "/check-in-codes/verify",
    checkInLimiter,
    validate(verifyCheckInCodeSchema),
    controller.verifyCheckInCode,
  );

  return router;
};

export const staffRouter = createStaffRouter();

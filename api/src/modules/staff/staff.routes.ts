import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./staff.controller";
import { checkInParamSchema, staffScheduleParamSchema } from "./staff.schema";

// /api/staff – lịch sân hôm nay và check-in (design staff-schedule 2). noStore ĐẦU TIÊN: mọi
// response (kể cả 401 / 403 / 400 / 404) không được cache. Vai trò kiểm TRƯỚC validate (không lộ
// schema cho khách hàng). Cụm được gán kiểm ở service, đọc DB mỗi request (ADR-0011).
// Chỉ rate limit chung 300 / 15 phút / IP (TL-10).
export const createStaffRouter = () => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.STAFF, Role.ADMIN));

  router.get("/venues", controller.listVenues);
  router.get(
    "/venues/:slug/schedule",
    validate(staffScheduleParamSchema, "params"),
    controller.getSchedule,
  );
  router.post("/bookings/:id/check-in", validate(checkInParamSchema, "params"), controller.checkIn);

  return router;
};

export const staffRouter = createStaffRouter();

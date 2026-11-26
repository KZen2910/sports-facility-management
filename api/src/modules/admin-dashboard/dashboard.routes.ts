import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./dashboard.controller";
import { occupancyQuerySchema, venueQuerySchema } from "./dashboard.schema";

// Trang tổng quan admin (design admin-dashboard 2.1): 4 API chỉ đọc dưới /api/admin/dashboard.
//   noStore ĐẦU TIÊN (mọi response kể cả 401 / 403 / 400 / 404 không được cache: có họ tên khách)
//   → requireAuth → requireRole(ADMIN) TRƯỚC validate (người không có quyền nhận 403, không 400).
// Không route ghi → không demo guard; Quản lý demo xem như Quản lý thường (BR-10, Q11). Rate limit
// chung 300 / 15 phút / IP (app.ts), không limiter riêng (BR-13).
export const adminDashboardRouter = Router();
adminDashboardRouter.use(noStore, requireAuth, requireRole(Role.ADMIN));

adminDashboardRouter.get("/revenue", validate(venueQuerySchema, "query"), controller.revenue);
adminDashboardRouter.get("/today", validate(venueQuerySchema, "query"), controller.today);
adminDashboardRouter.get(
  "/occupancy",
  validate(occupancyQuerySchema, "query"),
  controller.occupancy,
);
adminDashboardRouter.get("/overdue-tasks", controller.overdueTasks);

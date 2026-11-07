import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { idParamSchema, statusSchema } from "../../lib/commonSchemas";
import * as controller from "./court.controller";
import { courtSchema } from "./court.schema";

// /api/admin/courts – sửa, ngừng / mở lại sân con (US-05). Thêm sân con nằm ở
// POST /api/admin/venues/:id/courts (venue.routes.ts). Không có route DELETE (BR-07).
export const adminCourtRouter = Router();

// Kiểm tra quyền TRƯỚC validate (design 2).
adminCourtRouter.use(requireAuth, requireRole(Role.ADMIN));

adminCourtRouter.put(
  "/:id",
  validate(idParamSchema, "params"),
  validate(courtSchema),
  controller.update,
);
adminCourtRouter.patch(
  "/:id/status",
  validate(idParamSchema, "params"),
  validate(statusSchema),
  controller.setStatus,
);

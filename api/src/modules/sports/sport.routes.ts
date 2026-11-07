import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { idParamSchema, statusSchema } from "../../lib/commonSchemas";
import * as controller from "./sport.controller";
import { sportSchema } from "./sport.schema";

// /api/admin/sports – quản lý môn (US-06). Không có route DELETE (BR-07).
export const adminSportRouter = Router();

// Kiểm tra quyền TRƯỚC validate: người không có quyền không dò được quy tắc dữ liệu (design 2).
adminSportRouter.use(requireAuth, requireRole(Role.ADMIN));

adminSportRouter.get("/", controller.list);
adminSportRouter.post("/", validate(sportSchema), controller.create);
adminSportRouter.put(
  "/:id",
  validate(idParamSchema, "params"),
  validate(sportSchema),
  controller.update,
);
adminSportRouter.patch(
  "/:id/status",
  validate(idParamSchema, "params"),
  validate(statusSchema),
  controller.setStatus,
);

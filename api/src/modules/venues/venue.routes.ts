import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { idParamSchema, statusSchema } from "../../lib/commonSchemas";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as courtController from "../courts/court.controller";
import { courtSchema } from "../courts/court.schema";
import * as controller from "./venue.controller";
import { createVenueSchema, listVenuesQuery, updateVenueSchema } from "./venue.schema";

// /api/admin/venues – quản lý cụm sân (US-02..US-05). Không có route DELETE (BR-07).
export const adminVenueRouter = Router();

// Kiểm tra quyền TRƯỚC validate: người không có quyền không dò được quy tắc dữ liệu (design 2).
adminVenueRouter.use(requireAuth, requireRole(Role.ADMIN));

adminVenueRouter.get("/", validate(listVenuesQuery, "query"), controller.list);
adminVenueRouter.post("/", validate(createVenueSchema), controller.create);
adminVenueRouter.get("/:id", validate(idParamSchema, "params"), controller.getById);
adminVenueRouter.put(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateVenueSchema),
  controller.update,
);
adminVenueRouter.patch(
  "/:id/status",
  validate(idParamSchema, "params"),
  validate(statusSchema),
  controller.setStatus,
);
// Thêm sân con vào cụm (design 2.7, 2.14)
adminVenueRouter.post(
  "/:id/courts",
  validate(idParamSchema, "params"),
  validate(courtSchema),
  courtController.create,
);

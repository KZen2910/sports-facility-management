import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { idParamSchema } from "../../lib/commonSchemas";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./pricing.controller";
import { copyCourtsSchema, copyDaysSchema, dayParamSchema, saveDaySchema } from "./pricing.schema";

// /api/admin/courts/:id/price-rules – bảng giá của sân con (design 2). mergeParams để đọc :id
// của đường dẫn cha. Gắn trong app.ts TRƯỚC adminCourtRouter (requireAuth không chạy hai lần).
export const adminPricingRouter = Router({ mergeParams: true });

// Kiểm tra quyền TRƯỚC validate: người không có quyền không dò được quy tắc dữ liệu (TC-004).
adminPricingRouter.use(requireAuth, requireRole(Role.ADMIN));

adminPricingRouter.get("/", validate(idParamSchema, "params"), controller.get);
adminPricingRouter.put(
  "/days/:dayOfWeek",
  validate(dayParamSchema, "params"),
  validate(saveDaySchema),
  controller.saveDay,
);
adminPricingRouter.post(
  "/copy-days",
  validate(idParamSchema, "params"),
  validate(copyDaysSchema),
  controller.copyDays,
);
adminPricingRouter.get(
  "/copy-targets",
  validate(idParamSchema, "params"),
  controller.listCopyTargets,
);
adminPricingRouter.post(
  "/copy-courts",
  validate(idParamSchema, "params"),
  validate(copyCourtsSchema),
  controller.copyToCourts,
);

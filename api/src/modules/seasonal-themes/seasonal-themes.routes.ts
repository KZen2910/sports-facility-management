import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { createDemoReadonlyGuard } from "../../lib/demoGuard";
import { badRequest, notFound } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { seasonalWriteLimiter as defaultWriteLimiter } from "./seasonal-themes.rateLimit";
import { findThemeDefinition, isLunarTheme } from "./seasonal-themes.catalog";
import * as controller from "./seasonal-themes.controller";
import {
  type ThemeIdParam,
  themeIdParamSchema,
  updateLunarThemeSchema,
  updateSeasonalThemeSchema,
} from "./seasonal-themes.schema";

// Chủ đề theo mùa (design seasonal-themes 2). Hai router, mỗi router: noStore ĐẦU TIÊN, cuối router
// `unmatched` → 404 (cùng body với notFoundHandler chung).
//   /api/seasonal-themes: công khai, không đọc cookie; response 200 đặt Cache-Control max-age=60.
//   /api/admin/seasonal-themes: requireAuth → requireRole(ADMIN); PUT thêm demoGuard → writeLimiter (30 / 15 phút / tài khoản) →
//     validate(params) → validate(body) (403 trước 400).
const SEASONAL_THEME_DEMO_MESSAGE = "Tài khoản demo không được thực hiện thao tác này";

// Chọn schema body theo danh mục: chủ đề âm lịch dùng schema riêng; còn lại (kể cả mã lạ, để
// service trả 404) dùng schema ngày cố định như cũ.
// Hai middleware tạo một lần ở cấp module (không tạo lại mỗi request).
const validateLunarBody = validate(updateLunarThemeSchema);
const validateFixedBody = validate(updateSeasonalThemeSchema);
export const validateThemeBody: RequestHandler = (req, res, next) => {
  const params = req.validated?.params as ThemeIdParam | undefined;
  // Thiếu params đã kiểm: route bị sắp sai thứ tự middleware. Báo 400, không đoán schema.
  if (!params) return next(badRequest("Dữ liệu không hợp lệ"));
  const lunar = isLunarTheme(findThemeDefinition(params.themeId));
  (lunar ? validateLunarBody : validateFixedBody)(req, res, next);
};

const unmatched: RequestHandler = (req, _res, next) => {
  next(notFound(`Không có route ${req.method} ${req.originalUrl.split("?")[0] ?? ""}`));
};

export const createSeasonalThemeRouters = ({
  demoReadonlyEmails = env.DEMO_READONLY_EMAILS,
  writeLimiter = defaultWriteLimiter,
}: { demoReadonlyEmails?: readonly string[]; writeLimiter?: RequestHandler } = {}) => {
  const publicRouter = Router();
  publicRouter.use(noStore);
  publicRouter.get("/", controller.listPublic);
  publicRouter.use(unmatched);

  const demoGuard = createDemoReadonlyGuard(demoReadonlyEmails, SEASONAL_THEME_DEMO_MESSAGE);
  const admin = Router();
  admin.use(noStore, requireAuth, requireRole(Role.ADMIN));
  admin.get("/", controller.listAdmin);
  admin.put(
    "/:themeId",
    demoGuard,
    writeLimiter,
    validate(themeIdParamSchema, "params"),
    validateThemeBody,
    controller.update,
  );
  admin.use(unmatched);

  return { public: publicRouter, admin };
};

const routers = createSeasonalThemeRouters();
export const publicSeasonalThemeRouter = routers.public;
export const adminSeasonalThemeRouter = routers.admin;

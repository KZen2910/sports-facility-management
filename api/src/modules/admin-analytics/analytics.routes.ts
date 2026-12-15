import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { type ExportLock, exportLock as defaultLock } from "../admin-exports/exports.lock";
import { exportLimiter as defaultLimiter } from "../admin-exports/exports.rateLimit";
import * as controller from "./analytics.controller";
import {
  type AnalyticsLock,
  analyticsLock as defaultReadLock,
  holdUntilDone,
} from "./analytics.lock";
import {
  exportQuerySchema,
  groupedQuerySchema,
  rangeQuerySchema,
  timeseriesQuerySchema,
} from "./analytics.schema";

// Trang thống kê admin (design admin-analytics 2.1): 5 API đọc + 1 API xuất Excel dưới
// /api/admin/analytics.
//   noStore ĐẦU TIÊN (mọi response kể cả 401 / 403 / 400 / 404 không được cache)
//   → requireAuth → requireRole(ADMIN) TRƯỚC validate (người không có quyền nhận 403, không 400 – BR-01).
// Không route ghi → không demo guard (Quản lý demo xem như Quản lý thường, BR-16). A1–A5 dùng mức giới
// hạn chung 300 / 15 phút / IP (app.ts) CỘNG trần số request chạy đồng thời (analytics.lock.ts: 6 / tài
// khoản, 6 toàn hệ thống; 429 TOO_MANY_REQUESTS / 503 SERVER_BUSY), kiểm SAU validate để request sai
// không tốn chỗ. A6 dùng CHUNG limiter (10 / 15 phút / tài khoản) và khoá
// (1 file / tài khoản, trần 2 file toàn hệ thống) với /api/admin/exports/bookings (TQ-4).
export const createAdminAnalyticsRouter = ({
  limiter = defaultLimiter,
  lock = defaultLock,
  readLock = defaultReadLock,
  ...exportOptions
}: {
  limiter?: RequestHandler;
  lock?: ExportLock;
  readLock?: AnalyticsLock;
} & Partial<controller.AnalyticsExportRouteOptions> = {}) => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  router.get(
    "/summary",
    validate(rangeQuerySchema, "query"),
    readLock.middleware,
    holdUntilDone(controller.summary),
  );
  router.get(
    "/timeseries",
    validate(timeseriesQuerySchema, "query"),
    readLock.middleware,
    holdUntilDone(controller.timeseries),
  );
  router.get(
    "/breakdown",
    validate(rangeQuerySchema, "query"),
    readLock.middleware,
    holdUntilDone(controller.breakdown),
  );
  router.get(
    "/occupancy",
    validate(rangeQuerySchema, "query"),
    readLock.middleware,
    holdUntilDone(controller.occupancy),
  );
  router.get(
    "/customers",
    validate(groupedQuerySchema, "query"),
    readLock.middleware,
    holdUntilDone(controller.customers),
  );
  router.get(
    "/export",
    limiter,
    lock.middleware,
    validate(exportQuerySchema, "query"),
    controller.createExportHandler({
      ...controller.DEFAULT_EXPORT_ROUTE_OPTIONS,
      ...exportOptions,
    }),
  );
  return router;
};

export const adminAnalyticsRouter = createAdminAnalyticsRouter();

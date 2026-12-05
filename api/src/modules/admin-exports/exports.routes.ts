import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import {
  DEFAULT_ROUTE_OPTIONS,
  type ExportRouteOptions,
  createBookingsHandler,
} from "./exports.controller";
import { type ExportLock, exportLock as defaultLock } from "./exports.lock";
import { exportLimiter as defaultLimiter } from "./exports.rateLimit";
import { exportQuerySchema } from "./exports.schema";

// Xuất báo cáo Excel (design excel-export 2.2): GET /api/admin/exports/bookings.
//   noStore ĐẦU TIÊN (mọi response kể cả 401 / 403 / 400 / 422 không được cache)
//   → requireAuth → requireRole(ADMIN) TRƯỚC limiter và validate (khách / nhân viên nhận 403, không
//     tốn lượt của ai và không thấy schema – BR-01)
//   → limiter 10 / 15 phút / tài khoản (đếm mọi kết quả) → khoá "đang tạo" (1 file / tài khoản,
//     trần 2 file toàn hệ thống) → validate(exportQuerySchema, "query") → controller.
// Chỉ đọc, không có route ghi, không demo guard: Quản lý demo được xuất nhưng chỉ dữ liệu đơn của
// tài khoản seed (service, Q5). Nhận limiter / khoá / giới hạn làm tham số để test dựng router nhỏ.
export const createAdminExportRouter = ({
  limiter = defaultLimiter,
  lock = defaultLock,
  ...overrides
}: { limiter?: RequestHandler; lock?: ExportLock } & Partial<ExportRouteOptions> = {}) => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  router.get(
    "/bookings",
    limiter,
    lock.middleware,
    validate(exportQuerySchema, "query"),
    createBookingsHandler({ ...DEFAULT_ROUTE_OPTIONS, ...overrides }),
  );
  return router;
};

export const adminExportRouter = createAdminExportRouter();

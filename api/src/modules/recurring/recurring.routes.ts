import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { bookingLimiter } from "../bookings/booking.rateLimit";
import * as controller from "./recurring.controller";
import { recurringPreviewLimiter } from "./recurring.rateLimit";
import { createRecurringSchema, recurringPreviewQuerySchema } from "./recurring.schema";

// /api/recurring-bookings (design recurring-booking 2.3, 2.4). Nhận limiter làm tham số để test
// dựng app với limiter nhỏ.
// - limiter: mặc định là CÙNG instance bookingLimiter của POST /api/bookings → chung bộ đếm
//   `user:<id>`, một yêu cầu đặt chuỗi = 1 lượt (BR-10).
// - previewLimiter: bộ đếm RIÊNG `recurring-preview:user:<id>`, 120 / 15 phút (T-1).
export const createRecurringRouter = ({
  limiter = bookingLimiter,
  previewLimiter = recurringPreviewLimiter,
}: { limiter?: RequestHandler; previewLimiter?: RequestHandler } = {}) => {
  const router = Router();

  // noStore ĐẦU TIÊN: mọi response (kể cả 401 / 403 / 400 / 429) không được cache.
  // Vai trò kiểm TRƯỚC validate (không lộ schema cho người không có quyền).
  router.use(noStore, requireAuth, requireRole(Role.CUSTOMER));

  // Xem trước [Q17]: chỉ khách đã đăng nhập; limiter riêng TRƯỚC validate (request sai cũng bị đếm),
  // không tiêu lượt bookingLimiter
  router.get(
    "/preview",
    previewLimiter,
    validate(recurringPreviewQuerySchema, "query"),
    controller.preview,
  );

  // Đặt chuỗi: limiter TRƯỚC validate để request sai dữ liệu cũng bị đếm (như đặt một lần)
  router.post("/", limiter, validate(createRecurringSchema), controller.create);

  return router;
};

export const recurringRouter = createRecurringRouter();

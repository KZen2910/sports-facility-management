import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { bookingLimiter } from "../bookings/booking.rateLimit";
import * as controller from "./recurring.controller";
import { createRecurringSchema, recurringPreviewQuerySchema } from "./recurring.schema";

// /api/recurring-bookings (design recurring-booking 2.3, 2.4). Nhận limiter làm tham số để test
// dựng app với limiter nhỏ; mặc định là CÙNG instance bookingLimiter của POST /api/bookings → chung
// bộ đếm `user:<id>`, một yêu cầu đặt chuỗi = 1 lượt (BR-10).
export const createRecurringRouter = ({
  limiter = bookingLimiter,
}: { limiter?: RequestHandler } = {}) => {
  const router = Router();

  // noStore ĐẦU TIÊN: mọi response (kể cả 401 / 403 / 400) không được cache.
  // Vai trò kiểm TRƯỚC validate (không lộ schema cho người không có quyền).
  router.use(noStore, requireAuth, requireRole(Role.CUSTOMER));

  // Xem trước [Q17]: chỉ khách đã đăng nhập, KHÔNG qua bookingLimiter (chỉ rate limit chung theo IP)
  router.get("/preview", validate(recurringPreviewQuerySchema, "query"), controller.preview);

  // Đặt chuỗi: limiter TRƯỚC validate để request sai dữ liệu cũng bị đếm (như đặt một lần)
  router.post("/", limiter, validate(createRecurringSchema), controller.create);

  return router;
};

export const recurringRouter = createRecurringRouter();

import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { noStore } from "../../lib/http";
import { validate } from "../../middlewares/validate";
import * as controller from "./booking.controller";
import { bookingLimiter } from "./booking.rateLimit";
import { createBookingSchema, quoteQuerySchema } from "./booking.schema";

// Nhận limiter làm tham số để test 429 dựng router với limiter nhỏ (booking TC-050).
export const createBookingRouter = (limiter: RequestHandler = bookingLimiter) => {
  const router = Router();

  // GET /api/bookings/quote – báo giá công khai [TL-5]. Khai báo TRƯỚC POST và không có
  // requireAuth ở mức router; không đi qua bookingLimiter (chỉ rate limit chung theo IP).
  // noStore: không cache mọi response của báo giá, kể cả lỗi 400 / 404 / 422 (design 2.4).
  router.get("/quote", noStore, validate(quoteQuerySchema, "query"), controller.quote);

  // POST /api/bookings – khách đặt sân. Quyền kiểm TRƯỚC limiter (đếm theo tài khoản) và trước
  // validate (không lộ schema cho người không có quyền); limiter trước validate để request sai dữ
  // liệu cũng bị đếm [TL-8].
  router.post(
    "/",
    requireAuth,
    requireRole(Role.CUSTOMER),
    limiter,
    validate(createBookingSchema),
    controller.create,
  );

  return router;
};

export const bookingRouter = createBookingRouter();

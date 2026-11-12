import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../browse/browse.controller";
import type { CreateBookingInput, QuoteQuery } from "./booking.schema";
import * as bookingService from "./booking.service";

// Controller chỉ lấy dữ liệu từ request và trả response; logic nằm trong service.
// Express 5 tự chuyển lỗi của hàm async sang errorHandler, không cần try/catch.

// POST /api/bookings – userId lấy từ phiên (requireAuth), body đã qua validate (chỉ trường cho phép)
export const create = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const booking = await bookingService.createBooking(req.user.id, req.body as CreateBookingInput);
  res.status(201).json({ data: booking });
};

// GET /api/bookings/quote – công khai, không cache (giá có thể đổi bất cứ lúc nào)
export const quote = async (req: Request, res: Response) => {
  const query = req.validated?.query as QuoteQuery;
  sendJson(res, { data: await bookingService.quoteBooking(query) }, NO_STORE);
};

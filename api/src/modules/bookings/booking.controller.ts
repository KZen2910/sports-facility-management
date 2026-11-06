import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import type { CreateBookingInput } from "./booking.schema";
import * as bookingService from "./booking.service";

// Controller chỉ lấy dữ liệu từ request và trả response; logic nằm trong service.
// Express 5 tự chuyển lỗi của hàm async sang errorHandler, không cần try/catch.
export const create = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const booking = await bookingService.createBooking(req.user.id, req.body as CreateBookingInput);
  res.status(201).json({ data: booking });
};

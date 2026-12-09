import { notFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { loadOriginStarts } from "../bookings/booking.move.read";
import {
  type RecurringView,
  originInputsOf,
  recurringViewSelect,
  toRecurringView,
} from "./recurring.view";

// GET /api/me/recurring-bookings/:id (design recurring-booking 2.6, TL-3): một chuỗi của CHÍNH
// khách kèm mọi buổi và buổi nào còn huỷ được (hộp "Huỷ cả chuỗi").

const RECURRING_NOT_FOUND_MESSAGE = "Không tìm thấy chuỗi định kỳ";
export const recurringNotFound = () => notFound(RECURRING_NOT_FOUND_MESSAGE);

// userId (từ phiên) nằm trong `where`: chuỗi của người khác và chuỗi không tồn tại cho CÙNG 404
// (AC-03.3), không lộ chuỗi đó có tồn tại hay không.
export const getMyRecurring = async (
  userId: number,
  id: number,
  now: Date = new Date(),
): Promise<RecurringView> => {
  const row = await prisma.recurringBooking.findFirst({
    where: { id, userId },
    select: recurringViewSelect,
  });
  if (!row) throw recurringNotFound();
  return toRecurringView(row, now, await loadOriginStarts(originInputsOf(row)));
};

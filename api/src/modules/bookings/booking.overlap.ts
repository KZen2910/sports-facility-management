import type { Prisma } from "../../generated/prisma/client";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import type { prisma } from "../../lib/prisma";
import { MINUTE_MS } from "../../utils/time";
import { MAX_STORED_BOOKING_MINUTES } from "./booking.schema";

// Câu tìm đơn giữ chỗ theo KHOẢNG BAO (design recurring-booking 2.4 bước 8): một câu cho cả chuỗi
// định kỳ (xem trước + đặt); đặt một lần dùng cùng câu với khoảng [startAt, endAt) (TB-2).
//
//   WHERE court_id = ? AND status IN (PENDING, CONFIRMED, CHECKED_IN)
//     AND start_at < to AND start_at > from − MAX_STORED_BOOKING_MINUTES AND end_at > from
//
// Cận dưới `start_at > from − 240'` là ĐIỀU KIỆN THỪA, đúng nhờ bất biến "mọi đơn ĐÃ LƯU ≤
// MAX_STORED_BOOKING_MINUTES" (my-account Q-QA-05, ADR-0010; mọi đường tạo đơn qua
// assertBookingWindow): đơn nào có end_at > from thì start_at > from − 240'. Nhờ nó MySQL quét theo
// khoảng của index (court_id, start_at, end_at, status) – khoảng ~12 tuần của một sân – thay vì
// toàn bộ lịch sử sân; `status` nằm trong index nên lọc đơn huỷ ngay trên index (TB-2). Đọc
// thường, không FOR UPDATE → không gap lock (ADR-0001, ADR-0007). Kết quả gồm cả đơn của ngày khác
// trong khoảng bao; người gọi lọc từng buổi bằng `overlaps` (recurring.rules findConflicts).

type Db = Prisma.TransactionClient | typeof prisma;

const holdingRowSelect = {
  id: true,
  userId: true,
  startAt: true,
  endAt: true,
  recurringId: true,
} as const satisfies Prisma.BookingSelect;

type HoldingRow = Prisma.BookingGetPayload<{ select: typeof holdingRowSelect }>;

export const findHoldingInRange = (
  db: Db,
  courtId: number,
  from: Date,
  to: Date,
): Promise<HoldingRow[]> =>
  db.booking.findMany({
    where: {
      courtId,
      status: { in: HOLDING_STATUSES },
      startAt: { lt: to, gt: new Date(from.getTime() - MAX_STORED_BOOKING_MINUTES * MINUTE_MS) },
      endAt: { gt: from },
    },
    select: holdingRowSelect,
  });

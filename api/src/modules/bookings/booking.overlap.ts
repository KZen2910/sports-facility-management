import type { Prisma } from "../../generated/prisma/client";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import type { prisma } from "../../lib/prisma";
import { MAX_DURATION_MINUTES } from "./booking.schema";

// Câu tìm đơn giữ chỗ theo KHOẢNG BAO (design recurring-booking 2.4 bước 8): một câu cho cả chuỗi
// định kỳ (xem trước + đặt). Đặt một lần vẫn dùng câu cũ của booking.service (không đổi ở bước này).
//
//   WHERE court_id = ? AND status IN (PENDING, CONFIRMED, CHECKED_IN)
//     AND start_at < to AND start_at > from − MAX_DURATION_MINUTES AND end_at > from
//
// Cận dưới `start_at > from − 240'` là ĐIỀU KIỆN THỪA, đúng nhờ bất biến "mọi đơn ≤ 240 phút"
// (my-account Q-QA-05; mọi đường tạo đơn qua assertBookingWindow): đơn nào có end_at > from thì
// start_at > from − 240'. Nhờ nó MySQL quét theo khoảng của index (court_id, start_at, end_at) –
// khoảng ~12 tuần của một sân – thay vì toàn bộ lịch sử sân. Đọc thường, không FOR UPDATE → không
// gap lock (ADR-0001, ADR-0007). Kết quả gồm cả đơn của ngày khác trong khoảng bao; người gọi lọc
// từng buổi bằng `overlaps` (recurring.rules findConflicts).

type Db = Prisma.TransactionClient | typeof prisma;

const MINUTE_MS = 60_000;

export const holdingRowSelect = {
  id: true,
  userId: true,
  startAt: true,
  endAt: true,
  recurringId: true,
} as const satisfies Prisma.BookingSelect;

export type HoldingRow = Prisma.BookingGetPayload<{ select: typeof holdingRowSelect }>;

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
      startAt: { lt: to, gt: new Date(from.getTime() - MAX_DURATION_MINUTES * MINUTE_MS) },
      endAt: { gt: from },
    },
    select: holdingRowSelect,
  });

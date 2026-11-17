import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { addDaysToDateString } from "../../utils/time";
import { cancelPolicy } from "../bookings/booking.cancel.rules";
import { type SeriesStatus, fromDbDate, seriesStatus, sessionIndex } from "./recurring.rules";

// RecurringView – dạng trả về chung của đặt chuỗi (201, details của ALREADY_BOOKED), xem một chuỗi
// và huỷ chuỗi (design recurring-booking 2.4, 2.6). Chỉ cột cần hiển thị: KHÔNG có userId,
// createdAt của chuỗi, userId / cancelledBy của buổi.

export const recurringViewSelect = {
  id: true,
  dayOfWeek: true,
  startTime: true,
  endTime: true,
  startDate: true,
  weeks: true,
  court: {
    select: {
      id: true,
      name: true,
      sport: { select: { id: true, name: true } },
      venue: { select: { id: true, slug: true, name: true, address: true, isActive: true } },
    },
  },
  bookings: {
    select: {
      id: true,
      startAt: true,
      endAt: true,
      totalPrice: true,
      status: true,
      cancelledAt: true,
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
  },
} as const satisfies Prisma.RecurringBookingSelect;

export type RecurringRow = Prisma.RecurringBookingGetPayload<{
  select: typeof recurringViewSelect;
}>;

export type RecurringSessionView = {
  id: number;
  index: number; // "Buổi k/n", theo ngày VN (không đổi sau khi huỷ lẻ)
  startAt: Date;
  endAt: Date;
  totalPrice: string; // chuỗi Decimal VND
  status: BookingStatus;
  cancelledAt: Date | null;
  cancellable: boolean;
  cancelDeadline: Date | null;
};

export type RecurringView = {
  id: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  startDate: string; // yyyy-MM-dd ngày VN
  endDate: string; // ngày VN của buổi cuối = startDate + 7 × (weeks − 1)
  weeks: number;
  status: SeriesStatus;
  totalPrice: string; // Σ giá các buổi CHƯA huỷ, tính khi trả về [Q5]
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
  sessions: RecurringSessionView[];
  cancellableCount: number;
};

// `cancellable`, `cancelDeadline` từng buổi tính bằng CÙNG cancelPolicy với huỷ một buổi và câu
// UPDATE huỷ chuỗi (so tới mili giây), để giao diện và máy chủ không lệch nhau.
export const toRecurringView = (row: RecurringRow, now: Date): RecurringView => {
  const startDate = fromDbDate(row.startDate);
  const sessions = row.bookings.map((b): RecurringSessionView => {
    const { cancellable, cancelDeadline } = cancelPolicy(b, now);
    return {
      id: b.id,
      index: sessionIndex(startDate, b.startAt),
      startAt: b.startAt,
      endAt: b.endAt,
      totalPrice: b.totalPrice.toString(),
      status: b.status,
      cancelledAt: b.cancelledAt,
      cancellable,
      cancelDeadline,
    };
  });
  const totalPrice = row.bookings
    .filter((b) => b.status !== BookingStatus.CANCELLED)
    .reduce((sum, b) => sum.add(b.totalPrice), new Prisma.Decimal(0));
  return {
    id: row.id,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
    startDate,
    endDate: addDaysToDateString(startDate, 7 * (row.weeks - 1)),
    weeks: row.weeks,
    status: seriesStatus(row.bookings, now),
    totalPrice: totalPrice.toString(),
    court: { id: row.court.id, name: row.court.name, sport: row.court.sport },
    venue: row.court.venue,
    sessions,
    cancellableCount: sessions.filter((s) => s.cancellable).length,
  };
};

import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { addDaysToDateString, fromDbDate, sessionIndex } from "../../utils/time";
import { cancelPolicy } from "../bookings/booking.cancel.rules";
import { type SeriesStatus, seriesStatus } from "./recurring.rules";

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
      courtId: true, // chỉ để tìm chỗ ban đầu của buổi đã dời (TL-6), không đưa ra view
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

type RecurringSessionView = {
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
export const toRecurringView = (
  row: RecurringRow,
  now: Date,
  // id buổi → ngày bắt đầu ban đầu của buổi đã dời (TL-6, loadOriginStarts)
  originStarts: ReadonlyMap<number, Date> = new Map(),
): RecurringView => {
  const startDate = fromDbDate(row.startDate);
  const sessions = row.bookings.map((b): RecurringSessionView => {
    const { cancellable, cancelDeadline } = cancelPolicy(b, now);
    return {
      id: b.id,
      index: sessionIndex(startDate, originStarts.get(b.id) ?? b.startAt),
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

// Đầu vào của loadOriginStarts cho các buổi của một chuỗi
export const originInputsOf = (row: RecurringRow) =>
  row.bookings.map((b) => ({
    id: b.id,
    courtId: b.courtId,
    startAt: b.startAt,
    isRecurring: true,
  }));

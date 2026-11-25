import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import type { NotificationEvent } from "./events";
import type {
  BookingInfo,
  EmailData,
  Place,
  Recipient,
  SeriesInfo,
  SeriesPosition,
  SessionInfo,
} from "./templates/types";

// Nạp dữ liệu cho email (design email 3 `email.load.ts`). Chạy NỀN, SAU commit, bằng `prisma` đọc
// thường (không transaction, không khoá). Chỉ chọn cột được phép đưa vào thư (BR-08): KHÔNG đọc
// SĐT, tên / id Quản lý, lý do ngừng tài khoản. Đơn / chuỗi không còn (không thể xảy ra vì không
// xoá đơn) → null → dispatcher log `skipped reason=not_found`.

const DAY_MS = 24 * 60 * 60 * 1000;

const recipientSelect = {
  select: { email: true, name: true, isActive: true },
} as const satisfies Prisma.UserDefaultArgs;

const placeSelect = {
  select: {
    name: true,
    sport: { select: { name: true } },
    venue: { select: { name: true, address: true } },
  },
} as const satisfies Prisma.CourtDefaultArgs;

type PlaceRow = Prisma.CourtGetPayload<typeof placeSelect>;

const toPlace = (court: PlaceRow): Place => ({
  venueName: court.venue.name,
  venueAddress: court.venue.address,
  courtName: court.name,
  sportName: court.sport.name,
});

const bookingSelect = {
  id: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  court: placeSelect,
} as const satisfies Prisma.BookingSelect;

type BookingRow = Prisma.BookingGetPayload<{ select: typeof bookingSelect }>;

const toBookingInfo = (row: BookingRow): BookingInfo => ({
  id: row.id,
  startAt: row.startAt,
  endAt: row.endAt,
  totalPrice: row.totalPrice,
  ...toPlace(row.court),
});

// Đơn lẻ (sự kiện 1, 3, 5) kèm khách và vị trí trong chuỗi (k/n) nếu là buổi của chuỗi [TL-5, Q-QA-05]
const loadBooking = (bookingId: number) =>
  prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      ...bookingSelect,
      createdAt: true,
      cancelledAt: true,
      cancelReason: true,
      user: recipientSelect,
      recurring: {
        select: {
          weeks: true,
          bookings: { select: { id: true }, orderBy: [{ startAt: "asc" }, { id: "asc" }] },
        },
      },
    },
  });

type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>;

const positionOf = (row: LoadedBooking): SeriesPosition | null => {
  if (!row.recurring) return null;
  const index = row.recurring.bookings.findIndex((b) => b.id === row.id);
  return index < 0 ? null : { k: index + 1, n: row.recurring.weeks };
};

// Chuỗi (sự kiện 2, 4, 6): thông tin chuỗi + id mọi buổi theo startAt (để đánh số k/n)
const loadSeries = (recurringId: number) =>
  prisma.recurringBooking.findUnique({
    where: { id: recurringId },
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      weeks: true,
      user: recipientSelect,
      court: placeSelect,
      bookings: {
        select: { id: true, startAt: true, endAt: true, totalPrice: true, status: true },
        orderBy: [{ startAt: "asc" }, { id: "asc" }],
      },
    },
  });

type LoadedSeries = NonNullable<Awaited<ReturnType<typeof loadSeries>>>;

const toSeriesInfo = (row: LoadedSeries): SeriesInfo => ({
  id: row.id,
  dayOfWeek: row.dayOfWeek,
  startTime: row.startTime,
  endTime: row.endTime,
  weeks: row.weeks,
  ...toPlace(row.court),
});

const sessionsOf = (row: LoadedSeries, ids: ReadonlySet<number>): SessionInfo[] =>
  row.bookings.flatMap((b, i) =>
    ids.has(b.id)
      ? [
          {
            id: b.id,
            startAt: b.startAt,
            endAt: b.endAt,
            totalPrice: b.totalPrice,
            k: i + 1,
            n: row.weeks,
          },
        ]
      : [],
  );

// ĐÚNG các dòng mà câu UPDATE của thao tác này đã đổi (design 2.3): trong danh sách ứng viên, đã
// CANCELLED, cancelled_at = now của câu UPDATE (DATETIME(3), tới mili giây), đúng người huỷ. Buổi bị
// huỷ lẻ ở tab khác / bị check-in giữa hai câu không lọt vào.
type CancelledBy = { cancelledAt: Date; actor: CancelActor; adminId?: number };

const cancelledByThisUpdate = (
  candidateIds: number[],
  by: CancelledBy,
): Prisma.BookingWhereInput => ({
  id: { in: candidateIds },
  status: BookingStatus.CANCELLED,
  cancelledAt: by.cancelledAt,
  cancelledBy: by.actor,
  ...(by.adminId !== undefined ? { cancelledById: by.adminId } : {}),
});

const cancelledIdsOf = async (
  candidateIds: number[],
  by: CancelledBy,
  extra: Prisma.BookingWhereInput,
): Promise<Array<{ id: number; cancelReason: string | null }>> => {
  if (candidateIds.length === 0) return [];
  return prisma.booking.findMany({
    where: { ...cancelledByThisUpdate(candidateIds, by), ...extra },
    select: { id: true, cancelReason: true },
  });
};

const recipientOf = (user: Recipient): Recipient => ({
  email: user.email,
  name: user.name,
  isActive: user.isActive,
});

export const loadEmailData = async (event: NotificationEvent): Promise<EmailData | null> => {
  switch (event.kind) {
    case "BOOKING_CONFIRMED": {
      const row = await loadBooking(event.bookingId);
      if (!row) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        booking: toBookingInfo(row),
        createdAt: row.createdAt,
      };
    }
    case "BOOKING_CANCELLED_BY_CUSTOMER": {
      const row = await loadBooking(event.bookingId);
      if (!row?.cancelledAt) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        booking: toBookingInfo(row),
        cancelledAt: row.cancelledAt,
        position: positionOf(row),
      };
    }
    case "BOOKING_CANCELLED_BY_ADMIN": {
      const row = await loadBooking(event.bookingId);
      if (!row) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        booking: toBookingInfo(row),
        reason: row.cancelReason ?? "",
        position: positionOf(row),
      };
    }
    case "SERIES_CONFIRMED": {
      const row = await loadSeries(event.recurringId);
      if (!row || row.bookings.length === 0) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        series: toSeriesInfo(row),
        sessions: sessionsOf(row, new Set(row.bookings.map((b) => b.id))),
      };
    }
    case "SERIES_CANCELLED_BY_CUSTOMER": {
      const row = await loadSeries(event.recurringId);
      if (!row) return null;
      const cancelled = await cancelledIdsOf(
        event.candidateIds,
        { cancelledAt: event.cancelledAt, actor: CancelActor.CUSTOMER },
        { recurringId: event.recurringId },
      );
      if (cancelled.length === 0) return null;
      // Buổi vẫn giữ (AC-03.2): còn giữ chỗ và bắt đầu trong 24 giờ tới tính từ lúc huỷ
      const now = event.cancelledAt.getTime();
      const kept = row.bookings
        .filter(
          (b) =>
            (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
            b.startAt.getTime() > now &&
            b.startAt.getTime() < now + DAY_MS,
        )
        .map((b) => ({ startAt: b.startAt, endAt: b.endAt }));
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        series: toSeriesInfo(row),
        sessions: sessionsOf(row, new Set(cancelled.map((c) => c.id))),
        kept,
        cancelledAt: event.cancelledAt,
      };
    }
    case "SERIES_CANCELLED_BY_ADMIN": {
      const row = await loadSeries(event.recurringId);
      if (!row) return null;
      const cancelled = await cancelledIdsOf(
        event.candidateIds,
        { cancelledAt: event.cancelledAt, actor: CancelActor.ADMIN, adminId: event.adminId },
        { recurringId: event.recurringId },
      );
      if (cancelled.length === 0) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(row.user),
        series: toSeriesInfo(row),
        sessions: sessionsOf(row, new Set(cancelled.map((c) => c.id))),
        reason: cancelled[0]?.cancelReason ?? "",
      };
    }
    case "CUSTOMER_BOOKINGS_CANCELLED": {
      if (event.candidateIds.length === 0) return null;
      const [user, rows] = await Promise.all([
        prisma.user.findUnique({ where: { id: event.customerId }, ...recipientSelect }),
        prisma.booking.findMany({
          where: {
            ...cancelledByThisUpdate(event.candidateIds, {
              cancelledAt: event.cancelledAt,
              actor: CancelActor.ADMIN,
              adminId: event.adminId,
            }),
            userId: event.customerId,
          },
          select: { ...bookingSelect, cancelReason: true },
        }),
      ]);
      if (!user || rows.length === 0) return null;
      return {
        kind: event.kind,
        recipient: recipientOf(user),
        bookings: rows.map(toBookingInfo),
        reason: rows[0]?.cancelReason ?? "",
      };
    }
  }
};

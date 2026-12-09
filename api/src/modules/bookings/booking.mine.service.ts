import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { clampPage } from "../../lib/pagination";
import { prisma } from "../../lib/prisma";
import { MINUTE_MS, fromDbDate, sessionIndex } from "../../utils/time";
import {
  CANCELLABLE_STATUSES,
  cancelPolicy,
  earliestCancellableStart,
} from "./booking.cancel.rules";
import {
  MY_BOOKINGS_PAGE_SIZE,
  type MyBookingTab,
  type MyBookingsListQuery,
} from "./booking.mine.rules";
import { loadOrigins } from "./booking.move.read";
import { MAX_STORED_BOOKING_MINUTES } from "./booking.schema";

// "Đơn của tôi" (design my-account 2.2, BR-03). userId LUÔN lấy từ phiên (BR-02) và nằm trong
// `where` của mọi câu – không bao giờ đọc từ request. Nhận `now` để test cố định "bây giờ".

// Chỉ cột cần cho thẻ đơn: KHÔNG có userId, recurringId, createdAt, updatedAt (TC-015), KHÔNG
// cancelledById (id / tên Quản lý huỷ hộ không lộ cho khách – admin-bookings 2.8).
// `recurring` (recurring-booking 2.8): thông tin chuỗi để hiện nhãn "Định kỳ", "Buổi k/n".
// `cancelledBy`, `cancelReason` (admin-bookings 2.8, Q4): thẻ đơn huỷ hộ ghi "Sân đã huỷ đơn này: …".
export const myBookingSelect = {
  id: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  status: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelReason: true,
  court: {
    select: {
      id: true,
      name: true,
      sport: { select: { id: true, name: true } },
      venue: { select: { id: true, slug: true, name: true, address: true, isActive: true } },
    },
  },
  recurring: {
    select: {
      id: true,
      weeks: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      startDate: true,
    },
  },
} as const satisfies Prisma.BookingSelect;

type MyBookingRow = Prisma.BookingGetPayload<{ select: typeof myBookingSelect }>;

export type MyBookingView = {
  id: number;
  startAt: Date;
  endAt: Date;
  totalPrice: string; // chuỗi Decimal VND ("300000")
  status: BookingStatus;
  cancelledAt: Date | null;
  cancelledBy: CancelActor | null;
  // Lý do Quản lý huỷ hộ; CHỈ trả khi cancelledBy = ADMIN, còn lại null (admin-bookings 2.8)
  cancelReason: string | null;
  cancellable: boolean;
  cancelDeadline: Date | null;
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
  recurring: MyBookingRecurring | null; // null với đơn một lần
  // Đơn đã bị Quản lý dời và đang ở khác chỗ ban đầu (admin-calendar-dnd 2.9, US-04); null nếu không.
  // Chỉ sân + giờ ban đầu: không có tên Quản lý, không có giá.
  rescheduledFrom: { courtName: string; startAt: Date; endAt: Date } | null;
};

// Khối chuỗi của một buổi định kỳ (design recurring-booking 2.8). Không có userId, startDate.
export type MyBookingRecurring = {
  id: number;
  index: number; // Buổi k/n – theo ngày VN, không đổi sau khi huỷ lẻ (n = weeks)
  weeks: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  cancellableCount: number; // số buổi của chuỗi còn huỷ được lúc `now` (web hiện "Huỷ cả chuỗi" khi > 0)
};

// Số buổi còn huỷ được theo chuỗi (recurringId → số buổi). MỘT câu GROUP BY cho cả trang, chỉ chạy
// khi trang có buổi định kỳ; userId trong WHERE. Cùng điều kiện với câu UPDATE huỷ chuỗi
// (CANCELLABLE_STATUSES, start_at >= now + 24h) để số đếm khớp số buổi sẽ bị huỷ.
export const countCancellableBySeries = async (
  userId: number,
  recurringIds: number[],
  now: Date,
): Promise<Map<number, number>> => {
  const ids = [...new Set(recurringIds)];
  if (ids.length === 0) return new Map();
  const groups = await prisma.booking.groupBy({
    by: ["recurringId"],
    where: {
      recurringId: { in: ids },
      userId,
      status: { in: CANCELLABLE_STATUSES },
      startAt: { gte: earliestCancellableStart(now) },
    },
    _count: { _all: true },
  });
  const counts = new Map<number, number>();
  for (const g of groups) {
    if (g.recurringId !== null) counts.set(g.recurringId, g._count._all);
  }
  return counts;
};

const recurringIdsOf = (rows: MyBookingRow[]): number[] =>
  rows.flatMap((r) => (r.recurring ? [r.recurring.id] : []));

// Đổi nhiều dòng sang view, kèm cancellableCount của các chuỗi (0 hoặc 1 câu thêm)
export const toMyBookingViews = async (
  rows: MyBookingRow[],
  userId: number,
  now: Date,
): Promise<MyBookingView[]> => {
  const [counts, origins] = await Promise.all([
    countCancellableBySeries(userId, recurringIdsOf(rows), now),
    loadOrigins(rows.map((r) => ({ id: r.id, courtId: r.court.id, startAt: r.startAt }))),
  ]);
  return rows.map((row) => toMyBookingView(row, now, counts, origins.get(row.id) ?? null));
};

// `cancellable`, `cancelDeadline` tính bằng CÙNG hàm thuần với lệnh huỷ (booking.cancel.rules)
export const toMyBookingView = (
  row: MyBookingRow,
  now: Date,
  cancellableBySeries: Map<number, number>,
  origin: { spot: { startAt: Date; endAt: Date }; courtName: string } | null = null,
): MyBookingView => {
  const { cancellable, cancelDeadline } = cancelPolicy(row, now);
  const r = row.recurring;
  return {
    id: row.id,
    startAt: row.startAt,
    endAt: row.endAt,
    totalPrice: row.totalPrice.toString(),
    status: row.status,
    cancelledAt: row.cancelledAt,
    cancelledBy: row.cancelledBy,
    cancelReason: row.cancelledBy === CancelActor.ADMIN ? row.cancelReason : null,
    cancellable,
    cancelDeadline,
    court: { id: row.court.id, name: row.court.name, sport: row.court.sport },
    venue: row.court.venue,
    recurring: r
      ? {
          id: r.id,
          // "Buổi k/n" theo ngày GỐC khi buổi đã bị dời (TL-6)
          index: sessionIndex(fromDbDate(r.startDate), origin?.spot.startAt ?? row.startAt),
          weeks: r.weeks,
          dayOfWeek: r.dayOfWeek,
          startTime: r.startTime,
          endTime: r.endTime,
          cancellableCount: cancellableBySeries.get(r.id) ?? 0,
        }
      : null,
    rescheduledFrom: origin
      ? {
          courtName: origin.courtName,
          startAt: origin.spot.startAt,
          endAt: origin.spot.endAt,
        }
      : null,
  };
};

// Điều kiện và thứ tự sắp xếp của từng tab (bảng design 2.2). `id` là khoá phụ để phân trang ổn
// định khi 2 đơn cùng giờ bắt đầu. Tab "Đã huỷ" sắp theo giờ bắt đầu, không theo lúc huỷ [TL-4].
const tabQuery = (
  tab: MyBookingTab,
  userId: number,
  now: Date,
): { where: Prisma.BookingWhereInput; orderBy: Prisma.BookingOrderByWithRelationInput[] } => {
  const asc: Prisma.BookingOrderByWithRelationInput[] = [{ startAt: "asc" }, { id: "asc" }];
  const desc: Prisma.BookingOrderByWithRelationInput[] = [{ startAt: "desc" }, { id: "desc" }];
  switch (tab) {
    case "upcoming":
      return {
        where: {
          userId,
          status: { in: HOLDING_STATUSES },
          endAt: { gt: now }, // gồm đơn đang diễn ra [Q4]
          // ĐIỀU KIỆN THỪA để MySQL quét theo khoảng của index (user_id, start_at). Chỉ đúng nhờ
          // BẤT BIẾN "mọi đơn đã lưu dài ≤ MAX_STORED_BOOKING_MINUTES" (design my-account 2.2
          // [Q-QA-05], ADR-0010): đơn đang diễn ra bắt đầu không sớm hơn now − 240 phút. Mọi đường
          // tạo đơn phải qua assertBookingWindow (booking.rules.ts); seed tự kiểm.
          startAt: { gt: new Date(now.getTime() - MAX_STORED_BOOKING_MINUTES * MINUTE_MS) },
        },
        orderBy: asc,
      };
    case "past":
      return {
        where: {
          userId,
          status: { in: HOLDING_STATUSES },
          endAt: { lte: now },
          startAt: { lt: now }, // thừa, cùng lý do: quét theo khoảng của index
        },
        orderBy: desc,
      };
    case "cancelled":
      return { where: { userId, status: BookingStatus.CANCELLED }, orderBy: desc };
  }
};

export type MyBookingsResult = {
  data: MyBookingView[];
  meta: {
    tab: MyBookingTab;
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    serverTime: Date; // web tính độ lệch đồng hồ để tự ẩn nút "Huỷ đơn" khi hết hạn
  };
};

// GET /api/me/bookings. Đếm và lấy trang chạy song song (không cần transaction: lệch vài ms giữa 2
// câu không ảnh hưởng). Trang vượt số trang → kẹp về trang cuối [TL-9] và đọc lại đúng trang đó.
export const listMyBookings = async (
  userId: number,
  query: MyBookingsListQuery,
  now: Date = new Date(),
): Promise<MyBookingsResult> => {
  const { tab, page } = query;
  const pageSize = MY_BOOKINGS_PAGE_SIZE;
  const { where, orderBy } = tabQuery(tab, userId, now);
  const findPage = (p: number) =>
    prisma.booking.findMany({
      where,
      orderBy,
      skip: (p - 1) * pageSize,
      take: pageSize,
      select: myBookingSelect,
    });

  const [total, firstTry] = await Promise.all([prisma.booking.count({ where }), findPage(page)]);
  const { totalPages, actualPage } = clampPage(page, total, pageSize);
  const rows = total === 0 ? [] : actualPage === page ? firstTry : await findPage(actualPage);

  return {
    data: await toMyBookingViews(rows, userId, now),
    meta: { tab, page: actualPage, pageSize, total, totalPages, serverTime: now },
  };
};

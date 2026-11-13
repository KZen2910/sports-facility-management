import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { clampPage } from "../../lib/pagination";
import { prisma } from "../../lib/prisma";
import type { MyBookingTab, MyBookingsQuery } from "../me/me.schema";
import { MY_BOOKINGS_PAGE_SIZE } from "../me/me.schema";
import { cancelPolicy } from "./booking.cancel.rules";
import { MAX_DURATION_MINUTES } from "./booking.schema";

// "Đơn của tôi" (design my-account 2.2, BR-03). userId LUÔN lấy từ phiên (BR-02) và nằm trong
// `where` của mọi câu – không bao giờ đọc từ request. Nhận `now` để test cố định "bây giờ".

// Chỉ cột cần cho thẻ đơn: KHÔNG có userId, recurringId, createdAt, updatedAt, cancelledBy (TC-015)
export const myBookingSelect = {
  id: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  status: true,
  cancelledAt: true,
  court: {
    select: {
      id: true,
      name: true,
      sport: { select: { id: true, name: true } },
      venue: { select: { id: true, slug: true, name: true, address: true, isActive: true } },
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
  cancellable: boolean;
  cancelDeadline: Date | null;
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
};

// `cancellable`, `cancelDeadline` tính bằng CÙNG hàm thuần với lệnh huỷ (booking.cancel.rules)
export const toMyBookingView = (row: MyBookingRow, now: Date): MyBookingView => {
  const { cancellable, cancelDeadline } = cancelPolicy(row, now);
  return {
    id: row.id,
    startAt: row.startAt,
    endAt: row.endAt,
    totalPrice: row.totalPrice.toString(),
    status: row.status,
    cancelledAt: row.cancelledAt,
    cancellable,
    cancelDeadline,
    court: { id: row.court.id, name: row.court.name, sport: row.court.sport },
    venue: row.court.venue,
  };
};

const MINUTE_MS = 60_000;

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
          // BẤT BIẾN "mọi đơn dài ≤ MAX_DURATION_MINUTES" (design my-account 2.2 [Q-QA-05]): đơn
          // đang diễn ra bắt đầu không sớm hơn now − 240 phút. Mọi đường tạo đơn phải qua
          // assertBookingWindow (booking.rules.ts); seed tự kiểm.
          startAt: { gt: new Date(now.getTime() - MAX_DURATION_MINUTES * MINUTE_MS) },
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
  query: MyBookingsQuery,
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
    data: rows.map((row) => toMyBookingView(row, now)),
    meta: { tab, page: actualPage, pageSize, total, totalPages, serverTime: now },
  };
};

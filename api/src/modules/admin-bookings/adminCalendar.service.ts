import { Prisma } from "../../generated/prisma/client";
import type { BookingStatus } from "../../generated/prisma/enums";
import { byCourtOrder } from "../../lib/courtOrder";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { venueNotFound } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import {
  fromDbDate,
  minutesToHhmm,
  sessionIndex,
  vietnamDateString,
  vnDateRange,
  weekStartOf,
} from "../../utils/time";
import { isMovable } from "../bookings/booking.move.rules";
import { loadOrigins } from "../bookings/booking.move.read";
import { hidesContactOf } from "../../lib/demoViewer";
import { SLOT_MINUTES } from "../browse/browse.calc";
import {
  type StaffBookingItem,
  type StaffBookingRow,
  type StaffCourtSchedule,
  buildCourts,
  checkerIdsOf,
  gridBounds,
  staffBookingSelect,
  summarize,
} from "../staff/staff.view";
import type { CalendarQuery } from "./adminBookings.schema";
import { weekRange } from "./adminBookings.view";

// GET /api/admin/calendar (design admin-bookings 2.7, US-05, BR-10). Một cụm × 7 ngày. Dùng lại
// staffBookingSelect, buildCourts, gridBounds, summarize, checkerIdsOf (hàm thuần) của lịch nhân viên
// (item là StaffBookingItem nguyên vẹn – TL-10); tên người check-in lấy qua lib/userNames, không
// import service của module staff. Chỉ đọc, không khoá; số câu cố định.

// Khối đơn của lịch tổng = khối của lịch nhân viên (không đổi kiểu đó) + 2 cờ của dời đơn
// (admin-calendar-dnd 2.9): canMove (kéo được), moved (đang ở khác chỗ ban đầu)
export type AdminCalendarBooking = StaffBookingItem & { canMove: boolean; moved: boolean };
export type AdminCalendarCourt = Omit<StaffCourtSchedule, "bookings"> & {
  bookings: AdminCalendarBooking[];
};

export type AdminCalendar = {
  weekStart: string;
  days: string[];
  venue: {
    id: number;
    slug: string;
    name: string;
    isActive: boolean;
    openTime: string;
    closeTime: string;
  };
  slotMinutes: number;
  gridStart: string;
  gridEnd: string;
  // totalAmount: Σ giá đơn chưa huỷ (chuỗi Decimal) – "tạm tính", không phải doanh thu [Q16]
  summary: { total: number; checkedIn: number; totalAmount: string };
  courts: AdminCalendarCourt[];
};

export const getAdminCalendar = async (
  { venueId, week }: CalendarQuery,
  viewerId: number,
  now: Date = new Date(),
): Promise<{ data: AdminCalendar; meta: { serverTime: string } }> => {
  // 1 – tuần [00:00 VN Thứ Hai, 00:00 VN Thứ Hai tuần sau) [Q13]; không giới hạn quá khứ / tương lai
  const weekStart = weekStartOf(week ?? vietnamDateString(now));
  const { days, gte, lt } = weekRange(weekStart);

  // 2 – cụm + sân con. Quản lý thấy mọi cụm, kể cả cụm ngừng (BR-01) – không venueScopeWhere.
  const venue = await prisma.venue.findUnique({
    where: { id: venueId },
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
      openTime: true,
      closeTime: true,
      courts: {
        select: {
          id: true,
          name: true,
          isActive: true,
          sport: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!venue) throw venueNotFound();

  // 3 – đơn chưa huỷ có startAt trong tuần. Đơn không vượt nửa đêm (ADR-0004): 22:00–24:00 Chủ
  // Nhật thuộc tuần đó. court_id IN (…) để MySQL dùng range trên (court_id, start_at, end_at, status).
  const courtIds = venue.courts.map((c) => c.id);
  const rows: StaffBookingRow[] =
    courtIds.length === 0
      ? []
      : await prisma.booking.findMany({
          where: {
            courtId: { in: courtIds },
            status: { in: HOLDING_STATUSES },
            startAt: { gte, lt },
          },
          select: staffBookingSelect,
          orderBy: [{ startAt: "asc" }, { id: "asc" }],
        });

  // 4 – tên người check-in (chỉ khi có); người xem demo → che liên hệ khách thật (C-1)
  const [checkerNames, viewer] = await Promise.all([
    loadUserNames(checkerIdsOf(rows)),
    loadDemoViewer(viewerId),
  ]);

  // 5 – sân đang hoạt động + sân ngừng có đơn trong tuần (BR-10); lưới gộp mọi đơn của tuần
  // 4b – chỗ ban đầu của các đơn đã dời (+1 câu booking_moves, +1 câu tên sân khi có đơn đã dời)
  const origins = await loadOrigins(rows);
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const courts: AdminCalendarCourt[] = buildCourts(venue.courts, rows, checkerNames, viewer).map(
    (court) => ({
      ...court,
      bookings: court.bookings.map((item) => {
        const row = rowById.get(item.id);
        const origin = origins.get(item.id);
        return {
          ...item,
          // "Buổi k/n" theo ngày gốc (TL-6)
          recurring:
            item.recurring && row?.recurring && origin
              ? {
                  ...item.recurring,
                  index: sessionIndex(fromDbDate(row.recurring.startDate), origin.spot.startAt),
                }
              : item.recurring,
          canMove: row ? isMovable(row, now) && !hidesContactOf(viewer, row.userId) : false,
          moved: origin !== undefined,
        };
      }),
    }),
  );
  const grid = gridBounds(venue.openTime, venue.closeTime, rows);
  const totalAmount = rows.reduce((sum, r) => sum.add(r.totalPrice), new Prisma.Decimal(0));
  return {
    data: {
      weekStart,
      days,
      venue: {
        id: venue.id,
        slug: venue.slug,
        name: venue.name,
        isActive: venue.isActive,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
      },
      slotMinutes: SLOT_MINUTES,
      gridStart: minutesToHhmm(grid.start),
      gridEnd: minutesToHhmm(grid.end),
      summary: { ...summarize(rows), totalAmount: totalAmount.toString() },
      courts,
    },
    meta: { serverTime: now.toISOString() },
  };
};

// ----- Đọc khoảng ngày cho tool MCP lich_tong (design mcp-server 5.2, BR-10) -----
// Đơn chưa huỷ có startAt trong [00:00 VN `from`, 24:00 VN `to`), tuỳ chọn một cụm. Select KHÔNG có
// phone / email (BR-06). Dùng lại HOLDING_STATUSES, vnDateRange, byCourtOrder của lịch tổng.

export type CalendarRangeRow = {
  id: number;
  startAt: Date;
  endAt: Date;
  totalPrice: Prisma.Decimal;
  status: BookingStatus;
  court: { id: number; name: string; sport: { name: string }; venue: { name: string } };
  user: { name: string };
};

export const listCalendarRange = async (
  { from, to, venueId }: { from: string; to: string; venueId?: number | undefined },
  limit: number,
): Promise<{ total: number; rows: CalendarRangeRow[] }> => {
  const { gte, lt } = vnDateRange(from, to);
  const where: Prisma.BookingWhereInput = {
    status: { in: HOLDING_STATUSES },
    startAt: { gte, lt },
    ...(venueId === undefined ? {} : { court: { venueId } }),
  };
  const [total, rows] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      select: {
        id: true,
        startAt: true,
        endAt: true,
        totalPrice: true,
        status: true,
        court: {
          select: {
            id: true,
            name: true,
            sport: { select: { name: true } },
            venue: { select: { name: true } },
          },
        },
        user: { select: { name: true } },
      },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
      take: limit,
    }),
  ]);
  // Cùng giờ bắt đầu: sắp theo môn, tên sân kiểu "Sân 2" < "Sân 10" (byCourtOrder), cuối cùng theo id
  rows.sort(
    (a, b) =>
      a.startAt.getTime() - b.startAt.getTime() || byCourtOrder(a.court, b.court) || a.id - b.id,
  );
  return { total, rows };
};

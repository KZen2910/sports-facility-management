import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import { venueNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { diffMinutes, toVietnamParts, vietnamDateString } from "../../utils/time";
import { vnDateRange } from "../admin-bookings/adminBookings.view";
import { minutesToHhmm } from "../pricing/pricing.calc";
import {
  type Direction,
  type OccupancyHour,
  type OccupancyTotal,
  buildOccupancy,
  capacityByHour,
  comparePeriods,
  hourAxis,
} from "./dashboard.calc";
import { type PeriodKey, occupancyRange, revenuePeriods, scanRange } from "./dashboard.periods";
import type { OccupancyQuery, VenueQuery } from "./dashboard.schema";
import {
  bookedMinutesByHour,
  rawCount,
  rawDecimal,
  revenueTotals,
  todayCounts,
} from "./dashboard.sql";

// 4 API chỉ đọc của trang tổng quan (design admin-dashboard 2.3 – 2.6). Mỗi hàm nhận `now` làm tham
// số (test cố định giờ). Số câu SQL cố định, không phụ thuộc số đơn; không tải từng đơn về cộng
// (trừ "sắp diễn ra" LIMIT 5). Tiền: Decimal từ MySQL tới chuỗi trả về, không qua number.

type Meta = { meta: { serverTime: string } };
const metaOf = (now: Date): Meta["meta"] => ({ serverTime: now.toISOString() });

// Mọi sân con của cụm (kể cả sân / cụm ngừng – BR-03, Q-QA-02); cụm không tồn tại → 404.
// Không có venueId → null (mọi cụm, không lọc).
const courtIdsOfVenue = async (venueId: number | undefined): Promise<number[] | null> => {
  if (venueId === undefined) return null;
  const venue = await prisma.venue.findUnique({
    where: { id: venueId },
    select: { id: true, courts: { select: { id: true } } },
  });
  if (!venue) throw venueNotFound();
  return venue.courts.map((c) => c.id);
};

// ----- GET /api/admin/dashboard/revenue (US-01) -----

type Amount = { amount: string; count: number };
export type RevenuePeriodItem = {
  key: PeriodKey;
  from: string;
  to: string;
  amount: string; // chuỗi chỉ gồm chữ số (VND, Decimal.toFixed(0)) – BR-04
  count: number;
  previous: { from: string; to: string } & Amount;
  direction: Direction;
  changePercent: number | null;
};
export type DashboardRevenue = { venueId: number | null; periods: RevenuePeriodItem[] };

const ZERO_ROW = {
  today_amount: 0,
  today_count: 0,
  prev_today_amount: 0,
  prev_today_count: 0,
  week_amount: 0,
  week_count: 0,
  prev_week_amount: 0,
  prev_week_count: 0,
  month_amount: 0,
  month_count: 0,
  prev_month_amount: 0,
  prev_month_count: 0,
};

export const getRevenue = async (
  { venueId }: VenueQuery,
  now: Date = new Date(),
): Promise<{ data: DashboardRevenue } & Meta> => {
  const courtIds = await courtIdsOfVenue(venueId);
  const periods = revenuePeriods(vietnamDateString(now));
  const [today, week, month] = periods;
  if (!today || !week || !month) throw new Error("revenuePeriods phải trả 3 kỳ");

  // Cụm không có sân con → 0 cho mọi kỳ, không chạy câu tổng hợp
  const row =
    courtIds !== null && courtIds.length === 0
      ? ZERO_ROW
      : await revenueTotals(
          {
            today: vnDateRange(today.from, today.to),
            prevToday: vnDateRange(today.prevFrom, today.prevTo),
            week: vnDateRange(week.from, week.to),
            prevWeek: vnDateRange(week.prevFrom, week.prevTo),
            month: vnDateRange(month.from, month.to),
            prevMonth: vnDateRange(month.prevFrom, month.prevTo),
            scan: scanRange(periods),
          },
          courtIds,
        );

  const columns: Record<PeriodKey, { cur: [unknown, unknown]; prev: [unknown, unknown] }> = {
    today: {
      cur: [row.today_amount, row.today_count],
      prev: [row.prev_today_amount, row.prev_today_count],
    },
    week: {
      cur: [row.week_amount, row.week_count],
      prev: [row.prev_week_amount, row.prev_week_count],
    },
    month: {
      cur: [row.month_amount, row.month_count],
      prev: [row.prev_month_amount, row.prev_month_count],
    },
  };

  return {
    data: {
      venueId: venueId ?? null,
      periods: periods.map((p) => {
        const c = columns[p.key];
        const amount = rawDecimal(c.cur[0]);
        const previous = rawDecimal(c.prev[0]);
        return {
          key: p.key,
          from: p.from,
          to: p.to,
          amount: amount.toFixed(0),
          count: rawCount(c.cur[1]),
          previous: {
            from: p.prevFrom,
            to: p.prevTo,
            amount: previous.toFixed(0),
            count: rawCount(c.prev[1]),
          },
          ...comparePeriods(amount, previous),
        };
      }),
    },
    meta: metaOf(now),
  };
};

// ----- GET /api/admin/dashboard/today (US-02) -----

// KHÔNG phone, email, userId (BR-10, AC-02.3): chỉ họ tên khách
const upcomingSelect = {
  id: true,
  startAt: true,
  endAt: true,
  status: true,
  court: { select: { id: true, name: true, venue: { select: { id: true, name: true } } } },
  user: { select: { name: true } },
} as const satisfies Prisma.BookingSelect;

type UpcomingRow = Prisma.BookingGetPayload<{ select: typeof upcomingSelect }>;

export type UpcomingItem = {
  id: number;
  startAt: string;
  endAt: string;
  startTime: string; // "HH:mm" giờ VN
  endTime: string; // "24:00" khi kết thúc nửa đêm (ADR-0004)
  status: BookingStatus;
  venue: { id: number; name: string };
  court: { id: number; name: string };
  customerName: string;
};

export type DashboardToday = {
  date: string;
  counts: { playing: number; checkedIn: number; created: number; cancelled: number };
  upcoming: UpcomingItem[];
};

export const UPCOMING_LIMIT = 5;

const toUpcomingItem = (row: UpcomingRow): UpcomingItem => {
  const start = toVietnamParts(row.startAt).minuteOfDay;
  return {
    id: row.id,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    startTime: minutesToHhmm(start),
    endTime: minutesToHhmm(start + diffMinutes(row.startAt, row.endAt)),
    status: row.status,
    venue: { id: row.court.venue.id, name: row.court.venue.name },
    court: { id: row.court.id, name: row.court.name },
    customerName: row.user.name,
  };
};

export const getToday = async (
  { venueId }: VenueQuery,
  now: Date = new Date(),
): Promise<{ data: DashboardToday } & Meta> => {
  const courtIds = await courtIdsOfVenue(venueId);
  const date = vietnamDateString(now);
  const day = vnDateRange(date, date);
  const empty = courtIds !== null && courtIds.length === 0;

  const [counts, upcoming] = empty
    ? [null, []]
    : await Promise.all([
        todayCounts(day, courtIds),
        // Đơn chưa huỷ, chưa nhận sân, bắt đầu từ bây giờ tới hết hôm nay (AC-02.2, TL-7, Q8)
        prisma.booking.findMany({
          where: {
            startAt: { gte: now, lt: day.lt },
            status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
            ...(courtIds ? { courtId: { in: courtIds } } : {}),
          },
          orderBy: [{ startAt: "asc" }, { id: "asc" }],
          take: UPCOMING_LIMIT,
          select: upcomingSelect,
        }),
      ]);

  return {
    data: {
      date,
      counts: {
        playing: rawCount(counts?.playing),
        checkedIn: rawCount(counts?.checked_in),
        created: rawCount(counts?.created),
        cancelled: rawCount(counts?.cancelled),
      },
      upcoming: upcoming.map(toUpcomingItem),
    },
    meta: metaOf(now),
  };
};

// ----- GET /api/admin/dashboard/occupancy (US-03) -----

export type DashboardOccupancy = {
  range: number;
  from: string;
  to: string;
  hasActiveCourts: boolean;
  activeCourtCount: number;
  hasBookings: boolean;
  hours: OccupancyHour[];
  total: OccupancyTotal;
};

export const getOccupancy = async (
  { venueId, range }: OccupancyQuery,
  now: Date = new Date(),
): Promise<{ data: DashboardOccupancy } & Meta> => {
  // Kiểm cụm tồn tại trước (404), kể cả cụm ngừng (→ hasActiveCourts false – BR-08)
  if (venueId !== undefined) {
    const exists = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
    if (!exists) throw venueNotFound();
  }
  const { from, to } = occupancyRange(vietnamDateString(now), range);

  // Cụm đang hoạt động + sân con đang hoạt động, giờ mở cửa hiện tại (cả tử và mẫu – Q6)
  const venues = (
    await prisma.venue.findMany({
      where: { isActive: true, ...(venueId !== undefined ? { id: venueId } : {}) },
      select: {
        id: true,
        openTime: true,
        closeTime: true,
        courts: { where: { isActive: true }, select: { id: true } },
      },
    })
  ).filter((v) => v.courts.length > 0);
  const activeCourtIds = venues.flatMap((v) => v.courts.map((c) => c.id));

  const base = { range, from, to, activeCourtCount: activeCourtIds.length };
  if (activeCourtIds.length === 0) {
    return {
      data: {
        ...base,
        hasActiveCourts: false,
        hasBookings: false,
        hours: [],
        total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
      },
      meta: metaOf(now),
    };
  }

  const occVenues = venues.map((v) => ({
    openTime: v.openTime,
    closeTime: v.closeTime,
    activeCourts: v.courts.length,
  }));
  const axis = hourAxis(occVenues);
  const capacity = capacityByHour(occVenues, range);
  const rows = await bookedMinutesByHour(
    vnDateRange(from, to),
    axis[0] ?? 0,
    (axis[axis.length - 1] ?? 0) + 1,
    activeCourtIds,
  );
  const booked = new Map(rows.map((r) => [rawCount(r.hour), rawCount(r.booked_minutes)]));
  const { hours, total } = buildOccupancy(axis, capacity, booked);

  return {
    data: {
      ...base,
      hasActiveCourts: true,
      hasBookings: hours.some((h) => h.bookedMinutes > 0),
      hours,
      total,
    },
    meta: metaOf(now),
  };
};

// ----- GET /api/admin/dashboard/overdue-tasks (US-05) -----

// Đúng định nghĩa due=overdue của tasks (BR-12, Q10): có hạn, hạn < bây giờ, chưa Xong. Toàn hệ
// thống, không theo cụm. Chỉ đọc, không khoá task_boards (ADR-0013 chỉ ràng buộc lệnh ghi).
export const getOverdueTasks = async (
  now: Date = new Date(),
): Promise<{ data: { count: number } } & Meta> => ({
  data: {
    count: await prisma.task.count({
      where: { dueAt: { lt: now }, status: { not: TaskStatus.DONE } },
    }),
  },
  meta: metaOf(now),
});

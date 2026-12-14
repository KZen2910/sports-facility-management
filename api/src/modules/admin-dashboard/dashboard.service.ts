import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import { sportNotFound, venueNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import {
  diffMinutes,
  toVietnamParts,
  vietnamDateString,
  minutesToHhmm,
  vnDateRange,
} from "../../utils/time";
import {
  type Direction,
  type OccupancyHour,
  type OccupancyTotal,
  type OccupancyVenue,
  buildOccupancy,
  capacityByHour,
  comparePeriods,
  hourAxis,
} from "./dashboard.calc";
import {
  dateList,
  type PeriodKey,
  type RevenuePeriod,
  occupancyRange,
  revenuePeriods,
  scanRange,
  seriesDates,
  seriesRange,
} from "./dashboard.periods";
import type { OccupancyQuery, VenueQuery } from "./dashboard.schema";
import {
  type DailyRevenueRow,
  type DbClient,
  type RevenueRow,
  bookedMinutesByHour,
  dailyRevenue,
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
// `db`: prisma thường hoặc client của transaction (file xuất Excel dùng chung hàm này).
export const courtIdsOfVenue = async (
  venueId: number | undefined,
  db: Pick<PrismaClient, "venue"> = prisma,
): Promise<number[] | null> => {
  if (venueId === undefined) return null;
  const venue = await db.venue.findUnique({
    where: { id: venueId },
    select: { id: true, courts: { select: { id: true } } },
  });
  if (!venue) throw venueNotFound();
  return venue.courts.map((c) => c.id);
};

// Mọi sân con (kể cả sân / cụm / môn đã ngừng – BR-03, BR-06 của admin-analytics) khớp cụm VÀ môn
// (AND). Cụm không tồn tại → VENUE_NOT_FOUND, môn không tồn tại → SPORT_NOT_FOUND; không có bộ lọc →
// null (mọi sân). Chỉ lọc cụm thì đi đúng đường của courtIdsOfVenue (một câu).
export const courtIdsOf = async (
  { venueId, sportId }: { venueId?: number | undefined; sportId?: number | undefined },
  db: Pick<PrismaClient, "venue" | "sport" | "court"> = prisma,
): Promise<number[] | null> => {
  if (sportId === undefined) return courtIdsOfVenue(venueId, db);
  if (venueId !== undefined) {
    const venue = await db.venue.findUnique({ where: { id: venueId }, select: { id: true } });
    if (!venue) throw venueNotFound();
  }
  const sport = await db.sport.findUnique({ where: { id: sportId }, select: { id: true } });
  if (!sport) throw sportNotFound();
  const courts = await db.court.findMany({
    where: { sportId, ...(venueId !== undefined ? { venueId } : {}) },
    select: { id: true },
  });
  return courts.map((c) => c.id);
};

// ----- GET /api/admin/dashboard/revenue (US-01) -----

type Amount = { amount: string; count: number };
export type DailyAmount = { date: string; amount: string };
export type RevenuePeriodItem = {
  key: PeriodKey;
  from: string;
  to: string;
  amount: string; // chuỗi chỉ gồm chữ số (VND, Decimal.toFixed(0)) – BR-04
  count: number;
  previous: { from: string; to: string } & Amount;
  direction: Direction;
  changePercent: number | null;
  series: DailyAmount[]; // doanh thu từng ngày, đủ ngày, tăng dần (ui-polish đợt 2)
};
export type DashboardRevenue = { venueId: number | null; periods: RevenuePeriodItem[] };

const ZERO_ROW: RevenueRow = {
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

// Một kỳ của response từ dòng tổng hợp: đọc theo tên cột `${key}_…` / `prev_${key}_…` (kiểu
// RevenueColumn – sai tên cột là lỗi biên dịch). Tiền giữ Decimal tới chuỗi (BR-04).
const toPeriodItem = (
  p: RevenuePeriod,
  row: RevenueRow,
  daily: ReadonlyMap<string, Prisma.Decimal>,
): RevenuePeriodItem => {
  const amount = rawDecimal(row[`${p.key}_amount`]);
  const previous = rawDecimal(row[`prev_${p.key}_amount`]);
  return {
    key: p.key,
    from: p.from,
    to: p.to,
    amount: amount.toFixed(0),
    count: rawCount(row[`${p.key}_count`]),
    previous: {
      from: p.prevFrom,
      to: p.prevTo,
      amount: previous.toFixed(0),
      count: rawCount(row[`prev_${p.key}_count`]),
    },
    ...comparePeriods(amount, previous),
    // Ngày không có đơn → "0" (không bỏ ngày)
    series: seriesDates(p).map((date) => ({
      date,
      amount: (daily.get(date) ?? new Prisma.Decimal(0)).toFixed(0),
    })),
  };
};

const dailyMap = (rows: readonly DailyRevenueRow[]): Map<string, Prisma.Decimal> =>
  new Map(rows.map((r) => [String(r.day), rawDecimal(r.amount)]));

export const getRevenue = async (
  { venueId }: VenueQuery,
  now: Date = new Date(),
): Promise<{ data: DashboardRevenue } & Meta> => {
  const courtIds = await courtIdsOfVenue(venueId);
  const periods = revenuePeriods(vietnamDateString(now));
  const [today, week, month] = periods;

  // Cụm không có sân con → 0 cho mọi kỳ, không chạy câu tổng hợp
  const noCourts = courtIds !== null && courtIds.length === 0;
  const [row, daily] = noCourts
    ? [ZERO_ROW, []]
    : await Promise.all([
        revenueTotals(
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
        ),
        dailyRevenue(seriesRange(periods), courtIds),
      ]);
  const byDay = dailyMap(daily);

  return {
    data: { venueId: venueId ?? null, periods: periods.map((p) => toPeriodItem(p, row, byDay)) },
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

// Phần tính chung của trang tổng quan và file xuất Excel (excel-export 2.7): KHÔNG kiểm cụm tồn tại
// (nơi gọi tự kiểm). `userIds` ≠ null: phút đã đặt chỉ cộng đơn của các khách đó, sức chứa không đổi
// (file của Quản lý demo – excel-export Q5); mảng rỗng → 0 phút đã đặt, không chạy câu SQL.
export type OccupancyCore = Omit<DashboardOccupancy, "range">;

export type OccupancyDetail = { core: OccupancyCore; venues: OccupancyVenue[] };

// Cụm đang hoạt động có sân con đang hoạt động (lọc theo cụm / môn), giờ mở cửa hiện tại – dùng cho cả
// tử và mẫu (Q6). `sportId` lọc sân con theo môn (admin-analytics BR-07). Không kiểm cụm / môn tồn tại.
export const loadOccupancyScope = async (
  { venueId, sportId }: { venueId?: number | undefined; sportId?: number | undefined },
  db: Pick<PrismaClient, "venue"> = prisma,
): Promise<{ venues: OccupancyVenue[]; activeCourtIds: number[] }> => {
  const venues = (
    await db.venue.findMany({
      where: { isActive: true, ...(venueId !== undefined ? { id: venueId } : {}) },
      select: {
        id: true,
        openTime: true,
        closeTime: true,
        courts: {
          where: { isActive: true, ...(sportId !== undefined ? { sportId } : {}) },
          select: { id: true },
        },
      },
    })
  ).filter((v) => v.courts.length > 0);
  return {
    venues: venues.map((v) => ({
      openTime: v.openTime,
      closeTime: v.closeTime,
      activeCourts: v.courts.length,
    })),
    activeCourtIds: venues.flatMap((v) => v.courts.map((c) => c.id)),
  };
};

// Như computeOccupancy nhưng trả thêm giờ mở cửa và số sân đang hoạt động của từng cụm. `sportId` áp
// cho CẢ tử và mẫu (BR-07). Không kiểm cụm / môn tồn tại (nơi gọi tự kiểm).
export const computeOccupancyDetail = async (
  {
    from,
    to,
    venueId,
    sportId,
    userIds = null,
  }: {
    from: string;
    to: string;
    venueId?: number | undefined;
    sportId?: number | undefined;
    userIds?: readonly number[] | null;
  },
  db: DbClient & Pick<PrismaClient, "venue"> = prisma,
): Promise<OccupancyDetail> => {
  const days = dateList(from, to).length;
  const { venues: occVenues, activeCourtIds } = await loadOccupancyScope({ venueId, sportId }, db);

  const base = { from, to, activeCourtCount: activeCourtIds.length };
  if (activeCourtIds.length === 0) {
    return {
      core: {
        ...base,
        hasActiveCourts: false,
        hasBookings: false,
        hours: [],
        total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
      },
      venues: [],
    };
  }

  const axis = hourAxis(occVenues);
  const capacity = capacityByHour(occVenues, days);
  const rows =
    userIds !== null && userIds.length === 0
      ? []
      : await bookedMinutesByHour(
          vnDateRange(from, to),
          axis[0] ?? 0,
          (axis[axis.length - 1] ?? 0) + 1,
          activeCourtIds,
          db,
          userIds,
        );
  const booked = new Map(rows.map((r) => [rawCount(r.hour), rawCount(r.booked_minutes)]));
  const { hours, total } = buildOccupancy(axis, capacity, booked);

  return {
    core: {
      ...base,
      hasActiveCourts: true,
      hasBookings: hours.some((h) => h.bookedMinutes > 0),
      hours,
      total,
    },
    venues: occVenues,
  };
};

export const computeOccupancy = async (
  args: {
    from: string;
    to: string;
    venueId?: number | undefined;
    sportId?: number | undefined;
    userIds?: readonly number[] | null;
  },
  db: DbClient & Pick<PrismaClient, "venue"> = prisma,
): Promise<OccupancyCore> => (await computeOccupancyDetail(args, db)).core;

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
  const core = await computeOccupancy({ from, to, venueId });
  return { data: { range, ...core }, meta: metaOf(now) };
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

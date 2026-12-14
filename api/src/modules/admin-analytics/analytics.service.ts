import { Prisma } from "../../generated/prisma/client";
import type { ExpenseCategory } from "../../generated/prisma/enums";
import { EXPENSE_CATEGORIES } from "../../lib/expenseCategory";
import { sportNotFound, venueNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { fromDbDate, toDbDate, vietnamDateString, vnDateRange } from "../../utils/time";
import {
  bookedMinutesByHour,
  bookedMinutesByWeekdayHour,
  dailyRevenue,
  rawCount,
  rawDecimal,
  revenueByCourt,
} from "../admin-dashboard/dashboard.sql";
import {
  type Direction,
  buildOccupancy,
  capacityByHour,
  hourAxis,
} from "../admin-dashboard/dashboard.calc";
import { courtIdsOf, loadOccupancyScope } from "../admin-dashboard/dashboard.service";
import {
  type Breakdown,
  average,
  marginRate,
  metric,
  percentOfTotal,
  rateDiff,
  rollUpCourts,
} from "./analytics.calc";
import {
  type CostNotice,
  type MonthTotal,
  allocatedCost,
  apportionByCategory,
  costByBucket,
  missingCostNotices,
  venueMonthKey,
} from "./analytics.cost";
import {
  type AnalyticsGroup,
  type Bucket,
  autoGroup,
  buckets,
  daysBetween,
  lastDayOfMonth,
  monthStartOf,
  monthsOverlapping,
  previousPeriod,
  weekdayCounts,
} from "./analytics.periods";
import type { GroupedQuery, RangeQuery, TimeseriesQuery } from "./analytics.schema";
import {
  cancelStats,
  courtInfos,
  customerPoints,
  customerTotals,
  venueMonthsWithRevenue,
} from "./analytics.sql";

// 5 API đọc của trang thống kê (design admin-analytics 2.5 – 2.9) và phần dùng chung của file Excel
// (A6). Mỗi hàm nhận `now` (test cố định giờ) và `db` (prisma hoặc client của $transaction snapshot –
// ADR-0019). Các câu SQL chạy TUẦN TỰ (TQ-8: mỗi request giữ 1 kết nối). Doanh thu / lấp đầy dùng đúng
// hàm SQL và hàm tính của admin-dashboard; SQL chỉ gom tới mức ngày VN, việc gom tuần / tháng và phân
// bổ chi phí làm bằng hàm thuần + Decimal (Σ các điểm = thẻ chỉ số, đúng tới từng đồng).

export type Db = Prisma.TransactionClient;

type Scope = { venueId?: number | undefined; sportId?: number | undefined };

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const ZERO = D(0);

// Tiền trả dạng chuỗi số nguyên, có thể có dấu "-" (không bao giờ "-0")
export const money = (d: Prisma.Decimal): string => (d.isZero() ? "0" : d.toFixed(0));

// ----- Doanh thu theo ngày: MỘT câu cho kỳ này + kỳ trước -----

type DayRow = { day: string; amount: Prisma.Decimal; count: number; minutes: number };
type Totals = { amount: Prisma.Decimal; count: number; minutes: number };
type Period = { from: string; to: string };

const NO_TOTALS: Totals = { amount: ZERO, count: 0, minutes: 0 };

const sumRows = (rows: readonly DayRow[]): Totals =>
  rows.reduce<Totals>(
    (t, r) => ({
      amount: t.amount.plus(r.amount),
      count: t.count + r.count,
      minutes: t.minutes + r.minutes,
    }),
    NO_TOTALS,
  );

const rowsIn = (rows: readonly DayRow[], from: string, to: string): DayRow[] =>
  rows.filter((r) => r.day >= from && r.day <= to);

// courtIds = [] (cụm / môn không có sân con khớp): mọi số bằng 0, bỏ qua câu SQL
const loadDaily = async (
  span: Period,
  courtIds: readonly number[] | null,
  db: Db,
): Promise<DayRow[]> => {
  if (courtIds !== null && courtIds.length === 0) return [];
  const rows = await dailyRevenue(vnDateRange(span.from, span.to), courtIds, db);
  return rows.map((r) => ({
    day: String(r.day),
    amount: rawDecimal(r.amount),
    count: rawCount(r.count),
    minutes: rawCount(r.minutes),
  }));
};

// ----- Chi phí -----

type CostData = {
  totals: MonthTotal[]; // mỗi (cụm, tháng) có khoản: tổng
  categories: Map<string, Map<ExpenseCategory, Prisma.Decimal>>; // khoá venueId|yyyy-MM
  entered: Set<string>; // có khoản HOẶC đã đánh dấu "không có chi phí"
};

const monthKeyOf = (d: Date): string => fromDbDate(d).slice(0, 7);

const loadCost = async (
  from: string,
  to: string,
  venueId: number | undefined,
  db: Db,
): Promise<CostData> => {
  const range = {
    gte: toDbDate(monthStartOf(from)),
    lte: toDbDate(monthStartOf(to)),
  };
  const venueWhere = venueId === undefined ? {} : { venueId };
  const groups = await db.venueExpense.groupBy({
    by: ["venueId", "month", "category"],
    where: { month: range, ...venueWhere },
    _sum: { amount: true },
  });
  const free = await db.venueExpenseFreeMonth.findMany({
    where: { month: range, ...venueWhere },
    select: { venueId: true, month: true },
  });

  const categories = new Map<string, Map<ExpenseCategory, Prisma.Decimal>>();
  const totalsByKey = new Map<string, MonthTotal>();
  for (const g of groups) {
    const month = monthKeyOf(g.month);
    const key = venueMonthKey(g.venueId, month);
    const amount = g._sum.amount ?? ZERO;
    const perCat = categories.get(key) ?? new Map<ExpenseCategory, Prisma.Decimal>();
    perCat.set(g.category, (perCat.get(g.category) ?? ZERO).plus(amount));
    categories.set(key, perCat);
    const t = totalsByKey.get(key);
    totalsByKey.set(key, {
      venueId: g.venueId,
      month: `${month}-01`,
      total: (t?.total ?? ZERO).plus(amount),
    });
  }
  const entered = new Set(categories.keys());
  for (const f of free) entered.add(venueMonthKey(f.venueId, monthKeyOf(f.month)));
  return { totals: [...totalsByKey.values()], categories, entered };
};

const costOf = (cost: CostData, from: string, to: string): Prisma.Decimal =>
  cost.totals.reduce((s, m) => s.plus(allocatedCost(m.total, m.month, from, to)), ZERO);

const byCategoryOf = (
  cost: CostData,
  from: string,
  to: string,
): { category: ExpenseCategory; amount: string }[] => {
  const sums = new Map<ExpenseCategory, Prisma.Decimal>();
  for (const m of cost.totals) {
    const share = allocatedCost(m.total, m.month, from, to);
    if (share.isZero()) continue;
    const perCat = cost.categories.get(venueMonthKey(m.venueId, m.month.slice(0, 7)));
    if (!perCat) continue;
    for (const part of apportionByCategory(share, perCat)) {
      sums.set(part.category, (sums.get(part.category) ?? ZERO).plus(part.amount));
    }
  }
  return EXPENSE_CATEGORIES.flatMap((category) => {
    const amount = sums.get(category) ?? ZERO;
    return amount.isZero() ? [] : [{ category, amount }];
  })
    .sort(
      (a, b) =>
        b.amount.comparedTo(a.amount) ||
        EXPENSE_CATEGORIES.indexOf(a.category) - EXPENSE_CATEGORIES.indexOf(b.category),
    )
    .map((c) => ({ category: c.category, amount: money(c.amount) }));
};

// ----- A1 summary -----

type MetricOut<T> = {
  value: T;
  previous: T | null;
  direction: Direction | null;
  changePercent: number | null;
};

const moneyMetric = (cur: Prisma.Decimal, prev: Prisma.Decimal | null): MetricOut<string> => {
  const m = metric(cur, prev);
  return {
    value: money(m.value),
    previous: m.previous === null ? null : money(m.previous),
    direction: m.direction,
    changePercent: m.changePercent,
  };
};

const countMetric = (cur: number, prev: number | null): MetricOut<number> => {
  const m = metric(D(cur), prev === null ? null : D(prev));
  return {
    value: cur,
    previous: prev,
    direction: m.direction,
    changePercent: m.changePercent,
  };
};

// Giá trị trung bình có thể null (0 đơn): không so khi một bên null
const averageMetric = (
  cur: Prisma.Decimal | null,
  prev: Prisma.Decimal | null,
): MetricOut<string | null> => {
  if (cur === null || prev === null) {
    return {
      value: cur === null ? null : money(cur),
      previous: prev === null ? null : money(prev),
      direction: null,
      changePercent: null,
    };
  }
  return moneyMetric(cur, prev);
};

const rateOf = (cancelled: number, base: number): number | null =>
  base === 0 ? null : percentOfTotal(D(cancelled), D(base));

export type Summary = ReturnType<typeof toSummary>;

type SummaryParts = {
  from: string;
  to: string;
  includesFuture: boolean;
  prev: Period | null;
  cur: Totals;
  prevTotals: Totals | null;
  cancel: {
    cur: { cancelled: number; customer: number; admin: number; base: number };
    prev: { cancelled: number; customer: number; admin: number; base: number } | null;
  };
  cost: null | {
    cur: Prisma.Decimal;
    prev: Prisma.Decimal | null;
    byCategory: { category: ExpenseCategory; amount: string }[];
    notices: CostNotice[];
  };
};

const toSummary = (p: SummaryParts) => {
  const { cur, prevTotals: prev } = p;
  const profit = p.cost === null ? null : cur.amount.minus(p.cost.cur);
  const prevProfit =
    p.cost === null || prev === null || p.cost.prev === null
      ? null
      : prev.amount.minus(p.cost.prev);
  const rate = rateOf(p.cancel.cur.cancelled, p.cancel.cur.base);
  const prevRate = p.cancel.prev ? rateOf(p.cancel.prev.cancelled, p.cancel.prev.base) : null;
  const margin = profit === null ? null : marginRate(profit, cur.amount);
  const prevMargin =
    prevProfit === null || prev === null ? null : marginRate(prevProfit, prev.amount);
  return {
    from: p.from,
    to: p.to,
    days: daysBetween(p.from, p.to),
    includesFuture: p.includesFuture,
    previous: p.prev,
    revenue: moneyMetric(cur.amount, prev?.amount ?? null),
    bookings: countMetric(cur.count, prev?.count ?? null),
    soldMinutes: countMetric(cur.minutes, prev?.minutes ?? null),
    averageOrder: averageMetric(
      average(cur.amount, cur.count),
      prev === null ? null : average(prev.amount, prev.count),
    ),
    cancellation: {
      cancelled: p.cancel.cur.cancelled,
      base: p.cancel.cur.base,
      byCustomer: p.cancel.cur.customer,
      byAdmin: p.cancel.cur.admin,
      rate,
      previousRate: prevRate,
      diffPoints: rateDiff(rate, prevRate),
    },
    cost:
      p.cost === null
        ? null
        : {
            ...moneyMetric(p.cost.cur, p.cost.prev),
            byCategory: p.cost.byCategory,
            notices: p.cost.notices,
          },
    profit:
      profit === null
        ? null
        : {
            value: money(profit),
            previous: prevProfit === null ? null : money(prevProfit),
            diff: prevProfit === null ? null : money(profit.minus(prevProfit)),
          },
    margin:
      margin === null && profit === null
        ? null
        : {
            rate: margin,
            previousRate: prevMargin,
            diffPoints: rateDiff(margin, prevMargin),
          },
  };
};

// Cụm đang hoạt động + cụm có doanh thu trong kỳ (cho cảnh báo chưa nhập chi phí)
const loadNoticeVenues = async (
  venueId: number | undefined,
  revenueVenueIds: readonly number[],
  db: Db,
) =>
  db.venue.findMany({
    where:
      venueId !== undefined
        ? { id: venueId }
        : { OR: [{ isActive: true }, { id: { in: [...revenueVenueIds] } }] },
    select: { id: true, name: true, isActive: true, createdAt: true },
  });

export const getSummary = async (query: RangeQuery, now: Date = new Date(), db: Db = prisma) => {
  const { from, to, venueId, sportId } = query;
  const scope: Scope = { venueId, sportId };
  const courtIds = await courtIdsOf(scope, db);
  const prev = previousPeriod(from, to);
  const today = vietnamDateString(now);

  const rows = await loadDaily({ from: prev?.from ?? from, to }, courtIds, db);
  const cur = sumRows(rowsIn(rows, from, to));
  const prevTotals = prev ? sumRows(rowsIn(rows, prev.from, prev.to)) : null;

  // Huỷ: theo ngày chơi (start_at), cả hai kỳ trong một câu
  const empty = courtIds !== null && courtIds.length === 0;
  const curRange = vnDateRange(from, to);
  const prevRange = prev
    ? vnDateRange(prev.from, prev.to)
    : { gte: curRange.gte, lt: curRange.gte };
  const stats = empty ? null : await cancelStats(curRange, prevRange, courtIds, db);
  const cancelOf = (p: "cur" | "prev") => ({
    cancelled: stats ? rawCount(stats[`${p}_cancelled`]) : 0,
    customer: stats ? rawCount(stats[`${p}_cancelled_customer`]) : 0,
    admin: stats ? rawCount(stats[`${p}_cancelled_admin`]) : 0,
    base: stats ? rawCount(stats[`${p}_cancelled`]) + rawCount(stats[`${p}_revenue_count`]) : 0,
  });

  let cost: SummaryParts["cost"] = null;
  if (sportId === undefined) {
    // Chi phí nhập theo cụm: lọc môn thì không tính (BR-12)
    const data = await loadCost(prev?.from ?? from, to, venueId, db);
    const revenueMonths = empty ? [] : await venueMonthsWithRevenue(curRange, courtIds, db);
    const revenueKeys = new Set(
      revenueMonths.map((r) => venueMonthKey(Number(r.venue_id), String(r.month))),
    );
    const venues = await loadNoticeVenues(
      venueId,
      [...new Set(revenueMonths.map((r) => Number(r.venue_id)))],
      db,
    );
    cost = {
      cur: costOf(data, from, to),
      prev: prev ? costOf(data, prev.from, prev.to) : null,
      byCategory: byCategoryOf(data, from, to),
      notices: missingCostNotices({
        months: monthsOverlapping(from, to),
        venues,
        entered: data.entered,
        revenueVenueMonths: revenueKeys,
        currentMonth: today.slice(0, 7),
      }),
    };
  }

  return toSummary({
    from,
    to,
    includesFuture: to > today,
    prev,
    cur,
    prevTotals,
    cancel: { cur: cancelOf("cur"), prev: prev ? cancelOf("prev") : null },
    cost,
  });
};

// ----- A2 timeseries -----

export const resolveGroup = (q: { from: string; to: string; group?: AnalyticsGroup | undefined }) =>
  q.group ?? autoGroup(daysBetween(q.from, q.to));

const pointTotals = (rows: readonly DayRow[], b: Period): Totals =>
  sumRows(rowsIn(rows, b.from, b.to));

export const getTimeseries = async (query: TimeseriesQuery, db: Db = prisma) => {
  const { from, to, venueId, sportId } = query;
  const group = resolveGroup(query);
  const courtIds = await courtIdsOf({ venueId, sportId }, db);
  const prev = previousPeriod(from, to);
  const withPrev = query.compare === "1" && prev !== null;

  const rows = await loadDaily({ from: withPrev ? prev.from : from, to }, courtIds, db);
  const points = buckets(from, to, group);
  const costs = sportId === undefined ? await loadCost(prev?.from ?? from, to, venueId, db) : null;
  const costPerPoint = costs ? costByBucket(costs.totals, points) : null;
  const prevPoints = withPrev ? buckets(prev.from, prev.to, group) : [];

  const out = points.map((b, i) => {
    const t = pointTotals(rows, b);
    const cost = costPerPoint ? (costPerPoint[i] ?? ZERO) : null;
    const prevPoint = prevPoints[i];
    return {
      key: b.key,
      from: b.from,
      to: b.to,
      partial: b.partial,
      count: t.count,
      minutes: t.minutes,
      revenue: money(t.amount),
      cost: cost === null ? null : money(cost),
      profit: cost === null ? null : money(t.amount.minus(cost)),
      previousRevenue: prevPoint === undefined ? null : money(pointTotals(rows, prevPoint).amount),
    };
  });
  const total = sumRows(rowsIn(rows, from, to));
  const totalCost = costs ? costOf(costs, from, to) : null;
  return {
    group,
    previous: prev,
    points: out,
    totals: {
      count: total.count,
      minutes: total.minutes,
      revenue: money(total.amount),
      cost: totalCost === null ? null : money(totalCost),
      profit: totalCost === null ? null : money(total.amount.minus(totalCost)),
    },
  };
};

// ----- A3 breakdown -----

export type BreakdownOut = ReturnType<typeof toBreakdown>;

const toBreakdown = (b: Breakdown) => ({
  total: money(b.total),
  venues: b.venues.map((v) => ({ ...v, amount: money(v.amount) })),
  sports: b.sports.map((s) => ({ ...s, amount: money(s.amount) })),
  courts: b.courts.map((c) => ({ ...c, amount: money(c.amount) })),
  otherCourts:
    b.otherCourts === null ? null : { ...b.otherCourts, amount: money(b.otherCourts.amount) },
});

export const getBreakdown = async (query: RangeQuery, db: Db = prisma) => {
  const { from, to, venueId, sportId } = query;
  const courtIds = await courtIdsOf({ venueId, sportId }, db);
  const empty = courtIds !== null && courtIds.length === 0;
  const rows = empty ? [] : await revenueByCourt(vnDateRange(from, to), courtIds, db);
  const infos = await courtInfos(
    rows.map((r) => Number(r.id)),
    db,
  );
  const courts = infos.map((c) => ({
    id: Number(c.id),
    name: String(c.name),
    isActive: Boolean(Number(c.is_active)),
    venue: {
      id: Number(c.venue_id),
      name: String(c.venue_name),
      isActive: Boolean(Number(c.venue_is_active)),
    },
    sport: { id: Number(c.sport_id), name: String(c.sport_name) },
  }));
  return toBreakdown(
    rollUpCourts(
      rows.map((r) => ({
        id: Number(r.id),
        amount: rawDecimal(r.amount),
        count: rawCount(r.count),
      })),
      courts,
    ),
  );
};

// ----- A4 occupancy -----

const ISO_ORDER = [1, 2, 3, 4, 5, 6, 0] as const; // Thứ Hai … Chủ Nhật

const assertScopeExists = async ({ venueId, sportId }: Scope, db: Db) => {
  if (venueId !== undefined) {
    const v = await db.venue.findUnique({ where: { id: venueId }, select: { id: true } });
    if (!v) throw venueNotFound();
  }
  if (sportId !== undefined) {
    const s = await db.sport.findUnique({ where: { id: sportId }, select: { id: true } });
    if (!s) throw sportNotFound();
  }
};

export const getOccupancy = async (query: RangeQuery, db: Db = prisma) => {
  const { from, to, venueId, sportId } = query;
  await assertScopeExists({ venueId, sportId }, db);
  const { venues, activeCourtIds } = await loadOccupancyScope({ venueId, sportId }, db);
  if (activeCourtIds.length === 0) {
    return {
      hasActiveCourts: false,
      activeCourtCount: 0,
      rate: null as number | null,
      previousRate: null as number | null,
      diffPoints: null as number | null,
      hours: [] as number[],
      days: [] as OccupancyDay[],
    };
  }

  const axis = hourAxis(venues);
  const rows = await bookedMinutesByWeekdayHour(
    vnDateRange(from, to),
    axis[0] ?? 0,
    (axis[axis.length - 1] ?? 0) + 1,
    activeCourtIds,
    db,
  );
  const perDay = new Map<number, Map<number, number>>();
  const perHour = new Map<number, number>();
  for (const r of rows) {
    if (r.dow === null || r.dow === undefined) continue;
    const dow = rawCount(r.dow);
    const hour = rawCount(r.hour);
    const minutes = rawCount(r.booked_minutes);
    const m = perDay.get(dow) ?? new Map<number, number>();
    m.set(hour, minutes);
    perDay.set(dow, m);
    perHour.set(hour, (perHour.get(hour) ?? 0) + minutes);
  }

  // Thẻ của kỳ: cộng các thứ theo khung giờ = đúng bookedMinutesByHour (cùng `spans`)
  const days = daysBetween(from, to);
  const total = buildOccupancy(axis, capacityByHour(venues, days), perHour).total;

  const counts = weekdayCounts(from, to);
  const dayRows: OccupancyDay[] = ISO_ORDER.map((dow) => {
    const dayCount = counts.get(dow) ?? 0;
    const { hours } = buildOccupancy(
      axis,
      capacityByHour(venues, dayCount),
      perDay.get(dow) ?? new Map<number, number>(),
    );
    return {
      dayOfWeek: dow,
      dayCount,
      cells: hours.map((h) => ({
        hour: h.hour,
        bookedMinutes: h.bookedMinutes,
        capacityMinutes: h.capacityMinutes,
        rate: h.rate,
      })),
    };
  });

  // Kỳ trước: cùng cụm, cùng giờ mở cửa, cùng sân con (không lưu lịch sử – dashboard Q6) nên chỉ cần
  // thêm câu phút đã đặt, không đọc lại cụm. Cùng công thức với computeOccupancy của /admin.
  const prev = previousPeriod(from, to);
  let previousRate: number | null = null;
  if (prev) {
    const prevRows = await bookedMinutesByHour(
      vnDateRange(prev.from, prev.to),
      axis[0] ?? 0,
      (axis[axis.length - 1] ?? 0) + 1,
      activeCourtIds,
      db,
    );
    const prevBooked = new Map(prevRows.map((r) => [rawCount(r.hour), rawCount(r.booked_minutes)]));
    previousRate = buildOccupancy(
      axis,
      capacityByHour(venues, daysBetween(prev.from, prev.to)),
      prevBooked,
    ).total.rate;
  }
  return {
    hasActiveCourts: true,
    activeCourtCount: activeCourtIds.length,
    rate: total.rate,
    previousRate,
    diffPoints: rateDiff(total.rate, previousRate),
    hours: axis,
    days: dayRows,
  };
};

export type OccupancyDay = {
  dayOfWeek: number;
  dayCount: number;
  cells: { hour: number; bookedMinutes: number; capacityMinutes: number; rate: number | null }[];
};

// ----- A5 customers -----

export const getCustomers = async (query: GroupedQuery, db: Db = prisma) => {
  const { from, to, venueId, sportId } = query;
  const group = resolveGroup(query);
  const courtIds = await courtIdsOf({ venueId, sportId }, db);
  const points = buckets(from, to, group);
  const empty = courtIds !== null && courtIds.length === 0;
  const range = vnDateRange(from, to);
  const rows = empty ? [] : await customerPoints(range, courtIds, group, from, db);
  const totals = empty
    ? { new_customers: 0, returning_customers: 0 }
    : await customerTotals(range, courtIds, from, db);
  const byStart = new Map(rows.map((r) => [String(r.point_start), r]));
  return {
    group,
    points: points.map((b) => {
      const r = byStart.get(b.from);
      return {
        key: b.key,
        from: b.from,
        to: b.to,
        partial: b.partial,
        newCustomers: rawCount(r?.new_customers),
        returningCustomers: rawCount(r?.returning_customers),
      };
    }),
    totals: {
      newCustomers: rawCount(totals.new_customers),
      returningCustomers: rawCount(totals.returning_customers),
    },
  };
};

export { lastDayOfMonth, type Bucket };

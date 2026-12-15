import { Prisma } from "../../generated/prisma/client";
import { type Direction, comparePeriods } from "../admin-dashboard/dashboard.calc";

// Hàm tính chỉ số THUẦN của trang thống kê (design admin-analytics 2.3). Tiền là Prisma.Decimal; phần
// trăm làm tròn ROUND_HALF_UP (xa số 0 khi hoà). Dùng lại comparePeriods của admin-dashboard (BR-04).

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const ZERO = D(0);
const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;

export type Metric<T> = {
  value: T;
  previous: T | null;
  direction: Direction | null; // null: không có kỳ trước để so
  changePercent: number | null;
};

// Một chỉ số kỳ này so với kỳ trước (AC-04.4). prev = null → không so (direction, changePercent null).
export const metric = (
  cur: Prisma.Decimal,
  prev: Prisma.Decimal | null,
): Metric<Prisma.Decimal> => {
  if (prev === null) return { value: cur, previous: null, direction: null, changePercent: null };
  return { value: cur, previous: prev, ...comparePeriods(cur, prev) };
};

// Chênh lệch điểm % giữa hai số ĐÃ làm tròn (AC-04.4); một bên null → null
export const rateDiff = (cur: number | null, prev: number | null): number | null =>
  cur === null || prev === null ? null : cur - prev;

// Giá trị trung bình / đơn: amount ÷ count, làm tròn nửa lên tới đồng; 0 đơn → null (hiện "—")
export const average = (amount: Prisma.Decimal, count: number): Prisma.Decimal | null =>
  count === 0 ? null : amount.dividedBy(count).toDecimalPlaces(0, HALF_UP);

const roundedInt = (d: Prisma.Decimal): number => {
  const r = d.toDecimalPlaces(0, HALF_UP);
  return r.isZero() ? 0 : r.toNumber();
};

// Biên lợi nhuận: lợi nhuận × 100 ÷ doanh thu, số nguyên ROUND_HALF_UP (−118,75 → −119; 41,67 → 42);
// doanh thu 0 → null
export const marginRate = (profit: Prisma.Decimal, revenue: Prisma.Decimal): number | null =>
  revenue.isZero() ? null : roundedInt(profit.times(100).dividedBy(revenue));

// % của một phần trên tổng, số nguyên nửa lên (TQ-9); tổng 0 → 0. Tổng các % có thể 99 hoặc 101.
export const percentOfTotal = (part: Prisma.Decimal, total: Prisma.Decimal): number =>
  total.isZero() ? 0 : roundedInt(part.times(100).dividedBy(total));

// ----- Doanh thu theo cụm / môn / sân con (A3) -----

export type CourtRevenueRow = { id: number; amount: Prisma.Decimal; count: number };
export type CourtInfo = {
  id: number;
  name: string;
  isActive: boolean;
  venue: { id: number; name: string; isActive: boolean };
  sport: { id: number; name: string };
};

export type RevenueSlice = { amount: Prisma.Decimal; count: number; percent: number };
export type VenueSlice = RevenueSlice & { id: number; name: string; isActive: boolean };
export type SportSlice = RevenueSlice & { id: number; name: string };
export type CourtSlice = RevenueSlice & { id: number; name: string; venueName: string };
export type OtherCourts = RevenueSlice & { courtCount: number };
export type Breakdown = {
  total: Prisma.Decimal;
  venues: VenueSlice[];
  sports: SportSlice[];
  courts: CourtSlice[];
  otherCourts: OtherCourts | null;
};

export const TOP_COURTS = 10;

type Named = { name: string; amount: Prisma.Decimal };
// Giảm dần theo tiền, bằng nhau thì theo tên tiếng Việt (AC-02.2)
const byAmountThenName = (a: Named, b: Named): number =>
  b.amount.comparedTo(a.amount) || a.name.localeCompare(b.name, "vi");

// Cộng doanh thu theo sân con lên cụm và môn; sân con lấy top 10, còn lại gộp "Khác". Chỉ giữ mục có
// doanh thu > 0. Σ mỗi danh sách (gồm "Khác") = total.
export const rollUpCourts = (
  rows: readonly CourtRevenueRow[],
  courts: readonly CourtInfo[],
): Breakdown => {
  const info = new Map(courts.map((c) => [c.id, c]));
  const positive = rows.filter((r) => r.amount.greaterThan(0) && info.has(r.id));
  const total = positive.reduce((s, r) => s.plus(r.amount), ZERO);
  const slice = (amount: Prisma.Decimal, count: number): RevenueSlice => ({
    amount,
    count,
    percent: percentOfTotal(amount, total),
  });

  const venues = new Map<number, VenueSlice>();
  const sports = new Map<number, SportSlice>();
  const courtSlices: CourtSlice[] = [];
  for (const r of positive) {
    const c = info.get(r.id);
    if (!c) continue;
    const v = venues.get(c.venue.id);
    venues.set(c.venue.id, {
      id: c.venue.id,
      name: c.venue.name,
      isActive: c.venue.isActive,
      ...slice((v?.amount ?? ZERO).plus(r.amount), (v?.count ?? 0) + r.count),
    });
    const s = sports.get(c.sport.id);
    sports.set(c.sport.id, {
      id: c.sport.id,
      name: c.sport.name,
      ...slice((s?.amount ?? ZERO).plus(r.amount), (s?.count ?? 0) + r.count),
    });
    courtSlices.push({
      id: c.id,
      name: c.name,
      venueName: c.venue.name,
      ...slice(r.amount, r.count),
    });
  }

  const sortedCourts = courtSlices.sort(byAmountThenName);
  const rest = sortedCourts.slice(TOP_COURTS);
  const otherAmount = rest.reduce((s, c) => s.plus(c.amount), ZERO);
  return {
    total,
    venues: [...venues.values()].sort(byAmountThenName),
    sports: [...sports.values()].sort(byAmountThenName),
    courts: sortedCourts.slice(0, TOP_COURTS),
    otherCourts:
      rest.length === 0
        ? null
        : {
            ...slice(
              otherAmount,
              rest.reduce((n, c) => n + c.count, 0),
            ),
            courtCount: rest.length,
          },
  };
};

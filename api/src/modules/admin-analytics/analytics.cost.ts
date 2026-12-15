import { Prisma } from "../../generated/prisma/client";
import type { ExpenseCategory } from "../../generated/prisma/enums";
import { EXPENSE_CATEGORIES } from "../../lib/expenseCategory";
import { addDaysToDateString, vietnamDayStartUtc } from "../../utils/time";
import { lastDayOfMonth, monthStartOf } from "../admin-dashboard/dashboard.periods";
import { daysBetween } from "./analytics.periods";

// Phân bổ chi phí tháng xuống ngày / tuần / danh mục (design admin-analytics 2.3, ADR-0032). Hàm THUẦN,
// tiền luôn là Prisma.Decimal (VND nguyên), không Number / Float.

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const ZERO = D(0);

// Chi phí của MỘT cụm – tháng (tổng C) rơi vào [from, to]. n = số ngày của tháng, base = floor(C ÷ n),
// rem = C − base × n; k = số ngày của tháng nằm trong [from, to]. Kết quả = base × k, cộng thêm rem nếu
// [from, to] chứa ngày CUỐI tháng. Có tính cộng dồn theo ngày: Σ các đoạn liền nhau = chi phí cả kỳ.
export const allocatedCost = (
  total: Prisma.Decimal,
  monthStart: string,
  from: string,
  to: string,
): Prisma.Decimal => {
  const first = monthStartOf(monthStart);
  const last = lastDayOfMonth(first);
  const lo = from > first ? from : first;
  const hi = to < last ? to : last;
  if (lo > hi) return ZERO;
  const n = daysBetween(first, last);
  const base = total.divToInt(n);
  const rem = total.minus(base.times(n));
  const k = daysBetween(lo, hi);
  return base.times(k).plus(hi === last ? rem : ZERO);
};

export type MonthTotal = { venueId: number; month: string; total: Prisma.Decimal }; // month = "yyyy-MM-01"

// Chi phí của từng điểm (bucket): Σ allocatedCost của mọi cụm – tháng giao với điểm. Σ các điểm = chi
// phí của cả kỳ cho mọi độ chia (cộng dồn theo ngày); cụm – tháng chưa nhập không có dòng → tính 0.
export const costByBucket = (
  monthTotals: readonly MonthTotal[],
  points: readonly { from: string; to: string }[],
): Prisma.Decimal[] =>
  points.map((p) =>
    monthTotals.reduce((sum, m) => sum.plus(allocatedCost(m.total, m.month, p.from, p.to)), ZERO),
  );

export type CategoryShare = { category: ExpenseCategory; amount: Prisma.Decimal };

// Chia phần chi phí `share` (P) của MỘT cụm – tháng trong kỳ cho từng danh mục theo tỷ lệ số đã nhập,
// phương pháp PHẦN DƯ LỚN NHẤT: mỗi danh mục lấy floor(P × c ÷ C); phần còn thiếu chia mỗi đồng cho
// danh mục có phần lẻ lớn nhất, hoà thì theo thứ tự EXPENSE_CATEGORIES. Σ = P đúng tới từng đồng; kỳ
// trọn tháng (P = C) → đúng số đã nhập. C = 0 hoặc P = 0 → toàn 0 (không chia cho 0).
export const apportionByCategory = (
  share: Prisma.Decimal,
  amounts: ReadonlyMap<ExpenseCategory, Prisma.Decimal>,
): CategoryShare[] => {
  const cats = EXPENSE_CATEGORIES.map((category) => ({
    category,
    amount: amounts.get(category) ?? ZERO,
  }));
  const total = cats.reduce((s, c) => s.plus(c.amount), ZERO);
  if (total.isZero() || share.isZero()) return cats.map((c) => ({ ...c, amount: ZERO }));

  const parts = cats.map((c, index) => {
    const exact = share.times(c.amount);
    const floor = exact.divToInt(total);
    return { ...c, index, floor, fraction: exact.minus(floor.times(total)) };
  });
  const assigned = parts.reduce((s, p) => s.plus(p.floor), ZERO);
  let missing = share.minus(assigned).toNumber();
  const byFraction = [...parts].sort(
    (a, b) => b.fraction.comparedTo(a.fraction) || a.index - b.index,
  );
  const extra = new Set<number>();
  for (const p of byFraction) {
    if (missing <= 0) break;
    if (p.fraction.isZero()) break;
    extra.add(p.index);
    missing -= 1;
  }
  return parts.map((p) => ({
    category: p.category,
    amount: extra.has(p.index) ? p.floor.plus(1) : p.floor,
  }));
};

// ----- Cảnh báo chưa nhập chi phí (BR-13, QB-1) -----

export type NoticeLevel = "warning" | "info";
export type CostNotice = { venueId: number; venueName: string; month: string; level: NoticeLevel };

export type NoticeVenue = { id: number; name: string; isActive: boolean; createdAt: Date };

export const venueMonthKey = (venueId: number, month: string): string => `${venueId}|${month}`;

// months: các "yyyy-MM" giao với kỳ. entered: khoá `venueId|yyyy-MM` đã nhập (có khoản HOẶC đã đánh dấu
// "không có chi phí"). revenueVenueMonths: khoá có doanh thu trong tháng đó. currentMonth: "yyyy-MM" giờ
// VN hôm nay. Tháng < hiện tại → warning; = hiện tại → info; > hiện tại → không báo. Chỉ báo cụm
// đang hoạt động và đã tồn tại trong tháng (createdAt không muộn hơn cuối tháng, giờ VN), hoặc cụm có
// doanh thu trong tháng đó (QB-1).
export const missingCostNotices = ({
  months,
  venues,
  entered,
  revenueVenueMonths,
  currentMonth,
}: {
  months: readonly string[];
  venues: readonly NoticeVenue[];
  entered: ReadonlySet<string>;
  revenueVenueMonths: ReadonlySet<string>;
  currentMonth: string;
}): CostNotice[] => {
  const notices: CostNotice[] = [];
  for (const month of [...months].sort()) {
    if (month > currentMonth) continue;
    const endOfMonth = vietnamDayStartUtc(addDaysToDateString(lastDayOfMonth(`${month}-01`), 1));
    const level: NoticeLevel = month < currentMonth ? "warning" : "info";
    for (const v of venues) {
      const key = venueMonthKey(v.id, month);
      if (entered.has(key)) continue;
      const existedThen = v.isActive && v.createdAt.getTime() < endOfMonth.getTime();
      if (existedThen || revenueVenueMonths.has(key)) {
        notices.push({ venueId: v.id, venueName: v.name, month, level });
      }
    }
  }
  return notices.sort(
    (a, b) =>
      a.month.localeCompare(b.month) ||
      a.venueName.localeCompare(b.venueName, "vi") ||
      a.venueId - b.venueId,
  );
};

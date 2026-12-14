import { addDays, dayOfWeekOf } from "@/features/browse/dates";
import type { AnalyticsGroup, PeriodRange } from "./types";

// Kỳ và độ chia của trang Thống kê (design admin-analytics 2.3, 4.3). CÙNG định nghĩa với
// api/src/modules/admin-analytics/analytics.periods.ts: periods.parity.test.ts nạp file API và so
// `autoGroup`, `buckets`, `previousPeriod`, `weekdayCounts` trên cùng lưới ví dụ. Hàm thuần, không đọc
// đồng hồ: "hôm nay" luôn truyền vào. Mọi ngày là chuỗi "yyyy-MM-dd" (lịch Việt Nam).

export const MIN_ANALYTICS_DATE = "2000-01-01";
export const MAX_ANALYTICS_DATE = "2099-12-31";
export const MAX_ANALYTICS_DAYS = 366;
export const MAX_DAY_GROUP_DAYS = 92;

const DAY_MS = 86_400_000;
const parse = (date: string): number => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Số ngày tính cả hai đầu. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((parse(to) - parse(from)) / DAY_MS) + 1;

/** ≤ 31 ngày → Ngày, 32–92 → Tuần, > 92 → Tháng (BR-05). */
export function autoGroup(days: number): AnalyticsGroup {
  if (days <= 31) return "day";
  if (days <= MAX_DAY_GROUP_DAYS) return "week";
  return "month";
}

/** Ngày Thứ Hai của tuần chứa `date`. */
export function weekStartOf(date: string): string {
  const dow = dayOfWeekOf(date); // 0 = Chủ Nhật
  return addDays(date, -((dow + 6) % 7));
}

/** Ngày 1 của tháng chứa `date`. */
export const monthStartOf = (date: string): string => `${date.slice(0, 7)}-01`;

/** Ngày cuối của tháng chứa `date`. */
export function monthEndOf(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return addDays(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10), -1);
}

export type Bucket = { key: string; from: string; to: string; partial: boolean };

/** Các điểm của biểu đồ; điểm đầu / cuối bị kỳ cắt chỉ giữ phần trong kỳ và `partial = true`. */
export function buckets(from: string, to: string, group: AnalyticsGroup): Bucket[] {
  const result: Bucket[] = [];
  if (group === "day") {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      result.push({ key: d, from: d, to: d, partial: false });
    }
    return result;
  }
  let key = group === "week" ? weekStartOf(from) : monthStartOf(from);
  while (key <= to) {
    const end = group === "week" ? addDays(key, 6) : monthEndOf(key);
    const clippedFrom = key < from ? from : key;
    const clippedTo = end > to ? to : end;
    result.push({
      key,
      from: clippedFrom,
      to: clippedTo,
      partial: clippedFrom !== key || clippedTo !== end,
    });
    key = addDays(end, 1);
  }
  return result;
}

const addMonths = (monthStart: string, offset: number): string => {
  const total = Number(monthStart.slice(0, 4)) * 12 + (Number(monthStart.slice(5, 7)) - 1) + offset;
  const year = Math.floor(total / 12);
  return `${String(year).padStart(4, "0")}-${String(total - year * 12 + 1).padStart(2, "0")}-01`;
};

/**
 * Kỳ trước theo HÌNH DẠNG của khoảng (TQ-2, BR-11): trọn tháng → trọn tháng liền trước; trọn năm →
 * năm liền trước; còn lại → cùng số ngày liền ngay trước `from`. Bắt đầu trước 2000-01-01 → null.
 */
export function previousPeriod(from: string, to: string): PeriodRange | null {
  let result: PeriodRange;
  if (from.endsWith("-01-01") && to === `${from.slice(0, 4)}-12-31`) {
    const year = Number(from.slice(0, 4)) - 1;
    result = {
      from: `${String(year).padStart(4, "0")}-01-01`,
      to: `${String(year).padStart(4, "0")}-12-31`,
    };
  } else if (from.endsWith("-01") && from.length === 10 && to === monthEndOf(from)) {
    const prev = addMonths(from, -1);
    result = { from: prev, to: monthEndOf(prev) };
  } else {
    const days = daysBetween(from, to);
    result = { from: addDays(from, -days), to: addDays(from, -1) };
  }
  return result.from < MIN_ANALYTICS_DATE ? null : result;
}

/** Số ngày của từng thứ (0 = Chủ Nhật … 6) trong kỳ. */
export function weekdayCounts(from: string, to: string): Map<number, number> {
  const counts = new Map<number, number>();
  for (let d = 0; d < 7; d += 1) counts.set(d, 0);
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const dow = dayOfWeekOf(day);
    counts.set(dow, (counts.get(dow) ?? 0) + 1);
  }
  return counts;
}

// --- Kỳ nhanh của ô "Kỳ" (AC-01.2, BR-04) ---------------------------------------------------------

export const QUICK_PERIOD_KEYS = [
  "last7",
  "last30",
  "thisWeek",
  "lastWeek",
  "thisMonth",
  "lastMonth",
  "thisYear",
] as const;
export type QuickPeriodKey = (typeof QUICK_PERIOD_KEYS)[number];
export type PeriodKey = QuickPeriodKey | "custom";

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  last7: "7 ngày gần nhất",
  last30: "30 ngày gần nhất",
  thisWeek: "Tuần này",
  lastWeek: "Tuần trước",
  thisMonth: "Tháng này",
  lastMonth: "Tháng trước",
  thisYear: "Năm nay",
  custom: "Tuỳ chọn",
};

export const DEFAULT_PERIOD_KEY: QuickPeriodKey = "last30";

/** Khoảng của một kỳ nhanh theo "hôm nay" giờ VN. */
export function quickPeriod(key: QuickPeriodKey, today: string): PeriodRange {
  switch (key) {
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "thisWeek": {
      const from = weekStartOf(today);
      return { from, to: addDays(from, 6) };
    }
    case "lastWeek": {
      const from = addDays(weekStartOf(today), -7);
      return { from, to: addDays(from, 6) };
    }
    case "thisMonth": {
      const from = monthStartOf(today);
      return { from, to: monthEndOf(from) };
    }
    case "lastMonth": {
      const from = addMonths(monthStartOf(today), -1);
      return { from, to: monthEndOf(from) };
    }
    case "thisYear":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  }
}

/** Tên kỳ nhanh khi [from, to] khớp đúng một kỳ nhanh; không khớp → "custom". */
export function matchPeriodKey(from: string, to: string, today: string): PeriodKey {
  for (const key of QUICK_PERIOD_KEYS) {
    const range = quickPeriod(key, today);
    if (range.from === from && range.to === to) return key;
  }
  return "custom";
}

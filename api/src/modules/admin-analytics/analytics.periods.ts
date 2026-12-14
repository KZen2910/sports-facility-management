import { addDaysToDateString, dayOfWeekOfDateString, weekStartOf } from "../../utils/time";
import {
  addMonthsToMonthStart,
  dateList,
  lastDayOfMonth,
  monthStartOf,
} from "../admin-dashboard/dashboard.periods";

// Hàm ngày THUẦN của trang thống kê (design admin-analytics 2.3). Không đọc DB, không phụ thuộc TZ của
// máy chạy: ngày là chuỗi "yyyy-MM-dd" theo lịch VN, mọi phép tính qua utils/time (Date.UTC / getUTC*).

export const ANALYTICS_GROUPS = ["day", "week", "month"] as const;
export type AnalyticsGroup = (typeof ANALYTICS_GROUPS)[number];

export const MIN_ANALYTICS_DATE = "2000-01-01";
export const MAX_ANALYTICS_DAYS = 366;
export const MAX_DAY_GROUP_DAYS = 92;

const MS_PER_DAY = 86_400_000;

// Số ngày của [from, to], tính cả hai đầu (from = to → 1). to < from → 0.
export const daysBetween = (from: string, to: string): number => {
  if (to < from) return 0;
  const a = Date.parse(`${from}T00:00:00.000Z`);
  const b = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((b - a) / MS_PER_DAY) + 1;
};

// BR-05: ≤ 31 ngày → ngày, 32–92 → tuần, > 92 → tháng
export const autoGroup = (days: number): AnalyticsGroup =>
  days <= 31 ? "day" : days <= MAX_DAY_GROUP_DAYS ? "week" : "month";

export type Bucket = {
  key: string; // ngày | Thứ Hai của tuần | ngày 1 của tháng (đầy đủ, kể cả khi kỳ cắt ngang)
  from: string; // phần nằm TRONG kỳ
  to: string;
  partial: boolean; // điểm bị kỳ cắt ngang (BR-05)
};

const bucketKeyOf = (date: string, group: AnalyticsGroup): string =>
  group === "day" ? date : group === "week" ? weekStartOf(date) : monthStartOf(date);

const bucketEndOf = (key: string, group: AnalyticsGroup): string =>
  group === "day" ? key : group === "week" ? addDaysToDateString(key, 6) : lastDayOfMonth(key);

// Các điểm của biểu đồ theo thời gian, liền nhau, không hở, không chồng, tăng dần
export const buckets = (from: string, to: string, group: AnalyticsGroup): Bucket[] => {
  const result: Bucket[] = [];
  let cursor = from;
  while (cursor <= to) {
    const key = bucketKeyOf(cursor, group);
    const end = bucketEndOf(key, group);
    const pointTo = end < to ? end : to;
    result.push({ key, from: cursor, to: pointTo, partial: cursor !== key || pointTo !== end });
    cursor = addDaysToDateString(pointTo, 1);
  }
  return result;
};

const isFullMonth = (from: string, to: string): boolean =>
  from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && to === lastDayOfMonth(from);

const isFullYear = (from: string, to: string): boolean =>
  from.slice(5) === "01-01" && to.slice(5) === "12-31" && from.slice(0, 4) === to.slice(0, 4);

// Kỳ trước theo BR-11, suy ra từ HÌNH DẠNG của khoảng (TQ-2): trọn tháng → trọn tháng liền trước (dù
// khác số ngày); trọn năm → năm trước; còn lại → cùng số ngày, liền ngay trước `from`. Kỳ trước bắt
// đầu trước 2000-01-01 → null ("Không có kỳ trước").
export const previousPeriod = (from: string, to: string): { from: string; to: string } | null => {
  let prev: { from: string; to: string };
  if (isFullYear(from, to)) {
    const y = Number(from.slice(0, 4)) - 1;
    const year = String(y).padStart(4, "0");
    prev = { from: `${year}-01-01`, to: `${year}-12-31` };
  } else if (isFullMonth(from, to)) {
    const pf = addMonthsToMonthStart(from, -1);
    prev = { from: pf, to: lastDayOfMonth(pf) };
  } else {
    const n = daysBetween(from, to);
    prev = { from: addDaysToDateString(from, -n), to: addDaysToDateString(from, -1) };
  }
  return prev.from < MIN_ANALYTICS_DATE ? null : prev;
};

// Số ngày của mỗi thứ trong kỳ (0 = Chủ Nhật … 6 = Thứ Bảy) – mẫu số của bảng nhiệt
export const weekdayCounts = (from: string, to: string): Map<number, number> => {
  const counts = new Map<number, number>(Array.from({ length: 7 }, (_, d) => [d, 0]));
  for (const date of dateList(from, to)) {
    const dow = dayOfWeekOfDateString(date);
    counts.set(dow, (counts.get(dow) ?? 0) + 1);
  }
  return counts;
};

// Các tháng "yyyy-MM" giao với kỳ, tăng dần (kỳ 366 ngày → tối đa 13 tháng)
export const monthsOverlapping = (from: string, to: string): string[] => {
  const months: string[] = [];
  for (let m = monthStartOf(from); m <= to; m = addMonthsToMonthStart(m, 1)) {
    months.push(m.slice(0, 7));
  }
  return months;
};

export { dateList, lastDayOfMonth, monthStartOf };

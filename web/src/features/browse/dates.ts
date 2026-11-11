import { dayLabel, dayShortLabel, type DayOfWeek } from "@/features/pricing/days";

// Ngày theo lịch Việt Nam cho trang tra cứu (BR-03, BR-07). Mọi ngày là chuỗi "yyyy-MM-dd" giờ VN.
// Việt Nam cố định UTC+7, không có giờ mùa hè, nên cộng 7 giờ rồi đọc phần UTC là đúng ở mọi múi giờ
// máy (giống api/src/utils/time.ts). Không gọi new Date() ngầm: "bây giờ" luôn truyền vào.

/** Số ngày xem trước sau hôm nay: hôm nay + 13 = 14 ngày (giống MAX_DAYS_AHEAD của API). */
export const MAX_DAYS_AHEAD = 13;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ngày hôm nay theo giờ Việt Nam: 2026-11-11T17:10Z (00:10 VN 12/11) → "2026-11-12". */
export const vnToday = (now: Date = new Date()): string =>
  new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

/** Số phút đã qua trong ngày theo giờ Việt Nam (0–1439). */
export const vnMinuteOfDay = (now: Date): number => {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return vn.getUTCHours() * 60 + vn.getUTCMinutes();
};

const parse = (date: string): number => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Ngày có thật (chặn "2026-02-30"). */
export const isRealDate = (date: string): boolean => {
  if (!DATE_PATTERN.test(date)) return false;
  return new Date(parse(date)).toISOString().slice(0, 10) === date;
};

export const addDays = (date: string, days: number): string =>
  new Date(parse(date) + days * DAY_MS).toISOString().slice(0, 10);

/** 0 = Chủ nhật … 6 = Thứ 7. */
export const dayOfWeekOf = (date: string): DayOfWeek =>
  new Date(parse(date)).getUTCDay() as DayOfWeek;

/** 14 ngày từ hôm nay (VN) tới hôm nay + 13. */
export const browseDates = (now: Date = new Date()): string[] => {
  const today = vnToday(now);
  return Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i));
};

/** Ngày nằm trong [hôm nay VN, hôm nay VN + 13] và có thật. */
export const isBrowseDate = (date: string, now: Date = new Date()): boolean => {
  if (!isRealDate(date)) return false;
  const today = vnToday(now);
  return date >= today && date <= addDays(today, MAX_DAYS_AHEAD);
};

/** "2026-11-10" → "10/11". */
export const dayMonth = (date: string): string => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Nhãn 2 dòng của dải ngày: hôm nay → { top: "Hôm nay", bottom: "09/11" }; khác → "T3" / "10/11". */
export const dateChipLabel = (date: string, today: string): { top: string; bottom: string } => ({
  top: date === today ? "Hôm nay" : dayShortLabel(dayOfWeekOf(date)),
  bottom: dayMonth(date),
});

/** Nhãn đầy đủ (ô chọn ngày, aria-label): "Hôm nay, 09/11", "Thứ 3, 10/11", "Chủ nhật, 15/11". */
export const dateOptionLabel = (date: string, today: string): string =>
  `${date === today ? "Hôm nay" : dayLabel(dayOfWeekOf(date))}, ${dayMonth(date)}`;

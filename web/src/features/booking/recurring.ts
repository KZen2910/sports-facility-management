import { addDays, dayOfWeekOf } from "@/features/browse/dates";
import { formatDateString, formatRecurrence, minutesToHhmm } from "@/lib/format";

// Hàm thuần của đặt định kỳ phía web (design recurring-booking 4.6). Chỉ để hiện tóm tắt trước khi
// có xem trước; danh sách buổi, giá và tình trạng luôn lấy từ máy chủ.

const DAYS_PER_WEEK = 7;

/** Ngày của từng buổi: cộng 7 ngày theo lịch (chuỗi "yyyy-MM-dd"), không theo giờ máy. */
export const sessionDates = (date: string, weeks: number): string[] =>
  Array.from({ length: weeks }, (_, i) => addDays(date, i * DAYS_PER_WEEK));

type SummaryInput = { date: string; start: string; duration: number; weeks: number };

/** "Thứ Ba hằng tuần, 18:00 – 19:30, từ 17/11/2026 đến 05/01/2027 (8 buổi)" (AC-01.1). */
export function recurrenceSummary({ date, start, duration, weeks }: SummaryInput): string {
  const [hours, minutes] = start.split(":").map(Number);
  const end = minutesToHhmm(hours * 60 + minutes + duration);
  const dates = sessionDates(date, weeks);
  const schedule = formatRecurrence(dayOfWeekOf(date), start, end);
  const first = formatDateString(dates[0]);
  const last = formatDateString(dates[dates.length - 1]);
  return `${schedule}, từ ${first} đến ${last} (${weeks} buổi)`;
}

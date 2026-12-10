import { formatDate } from "../../../lib/vnFormat";
import {
  MINUTE_MS,
  MINUTES_PER_DAY,
  hhmmToMinutes,
  minutesToHhmm,
  toVietnamParts,
  vietnamDayStartUtc,
} from "../../../utils/time";

// Ngày "yyyy-MM-dd" + giờ "HH:mm" theo GIỜ VIỆT NAM ↔ thời điểm UTC (design ai-assistant 2.4).
// Dùng helper có sẵn (utils/time), không phụ thuộc múi giờ của máy chạy (TZ). "24:00" hợp lệ cho
// giờ kết thúc (ADR-0004).

export const toInstant = (ngay: string, hhmm: string): Date =>
  new Date(vietnamDayStartUtc(ngay).getTime() + hhmmToMinutes(hhmm) * MINUTE_MS);

// Giờ trong ngày VN của một thời điểm, dạng "HH:mm"
export const hhmmOf = (at: Date): string => minutesToHhmm(toVietnamParts(at).minuteOfDay);

// Giờ KẾT THÚC của một khung: đúng 00:00 ngày sau → "24:00"
export const endHhmmOf = (startAt: Date, endAt: Date): string => {
  const end = toVietnamParts(endAt).minuteOfDay;
  const start = toVietnamParts(startAt).minuteOfDay;
  return end <= start ? minutesToHhmm(MINUTES_PER_DAY) : minutesToHhmm(end);
};

// "2026-12-11" → "11/12/2026"
export const displayDate = (ngay: string): string => formatDate(vietnamDayStartUtc(ngay));

export const rangeText = (startMinute: number, endMinute: number): string =>
  `${minutesToHhmm(startMinute)}–${minutesToHhmm(endMinute)}`;

import { addDays, isRealDate } from "@/features/browse/dates";
import {
  DEFAULT_DURATION,
  DURATIONS,
  MAX_DAYS_AHEAD,
  MAX_INT_ID,
  RECURRING_DEFAULT_WEEKS,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  START_PATTERN,
} from "./constants";
import type { BookingMode, BookingSelection } from "./types";

// Tham số URL của /booking/new (design booking 4.1), lọc MỀM: tham số sai không làm hỏng trang mà
// thay bằng giá trị mặc định. ?courtId=5&date=2026-11-12&start=18:00&duration=90
// Đặt định kỳ thêm &mode=recurring&weeks=8 (design recurring-booking 4.1); link từ lưới giờ không có
// `mode` nên luôn mở "Một lần" [Q18].

/** Đọc từ URLSearchParams (trình duyệt) hoặc searchParams của page (server). */
export type RawParams = { getAll: (name: string) => string[] };

const single = (params: RawParams, name: string): string | null => {
  const values = params.getAll(name);
  // Lặp tham số (?courtId=1&courtId=2) là URL sai: coi như thiếu
  return values.length === 1 ? values[0] : null;
};

/** "5" → 5; thiếu, "abc", "0", "-5", "1.5", "" → null (trang hiện "Không tìm thấy sân để đặt"). */
export function parseCourtId(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return id > 0 && id <= MAX_INT_ID ? id : null;
}

/** Ngày có thật trong [hôm nay, hôm nay + 13] (giờ VN); sai → hôm nay. */
export function parseDate(value: string | null, today: string): string {
  if (value === null || !isRealDate(value)) return today;
  return value >= today && value <= addDays(today, MAX_DAYS_AHEAD) ? value : today;
}

/** Mốc 30 phút "18:00", "18:30"; sai định dạng → null (chưa chọn giờ). */
export const parseStart = (value: string | null): string | null =>
  value !== null && START_PATTERN.test(value) ? value : null;

/** 60, 90, …, 240; sai → 60. */
export function parseDuration(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) return DEFAULT_DURATION;
  const minutes = Number(value);
  return DURATIONS.includes(minutes) ? minutes : DEFAULT_DURATION;
}

/** Chỉ đúng chữ "recurring" mới là định kỳ; thiếu / sai → "once". */
export const parseMode = (value: string | null): BookingMode =>
  value === "recurring" ? "recurring" : "once";

/** Số nguyên 2–12; sai → 4. */
export function parseWeeks(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) return RECURRING_DEFAULT_WEEKS;
  const weeks = Number(value);
  return weeks >= RECURRING_MIN_WEEKS && weeks <= RECURRING_MAX_WEEKS
    ? weeks
    : RECURRING_DEFAULT_WEEKS;
}

export function parseBookingParams(params: RawParams, today: string): BookingSelection {
  const mode = parseMode(single(params, "mode"));
  return {
    courtId: parseCourtId(single(params, "courtId")),
    date: parseDate(single(params, "date"), today),
    start: parseStart(single(params, "start")),
    duration: parseDuration(single(params, "duration")),
    mode,
    // `weeks` chỉ có nghĩa ở chế độ định kỳ
    weeks: mode === "recurring" ? parseWeeks(single(params, "weeks")) : RECURRING_DEFAULT_WEEKS,
  };
}

/**
 * Chuỗi query sau khi ghi lựa chọn, giữ các tham số khác (AC-02.1). `start` null → bỏ tham số;
 * `courtId` null → giữ nguyên giá trị cũ trên URL.
 */
export function bookingSearch(current: string, selection: BookingSelection): string {
  const params = new URLSearchParams(current);
  if (selection.courtId !== null) params.set("courtId", String(selection.courtId));
  params.set("date", selection.date);
  if (selection.start === null) params.delete("start");
  else params.set("start", selection.start);
  params.set("duration", String(selection.duration));
  if (selection.mode === "recurring") {
    params.set("mode", "recurring");
    params.set("weeks", String(selection.weeks));
  } else {
    params.delete("mode");
    params.delete("weeks");
  }
  // Giữ "18:00" dễ đọc như link của lưới (bookingHref); ":" hợp lệ trong query
  const query = params.toString().replace(/%3A/gi, ":");
  return query ? `?${query}` : "";
}

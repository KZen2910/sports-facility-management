// Hằng số đặt sân, cùng giá trị với API (api/src/modules/bookings/booking.schema.ts, parity TC-124).
export { MAX_DAYS_AHEAD } from "@/features/browse/dates";

export const MIN_DURATION_MINUTES = 60;
export const MAX_DURATION_MINUTES = 240;
export const SLOT_MINUTES = 30;
export const UPCOMING_BOOKING_LIMIT = 10;
export const MAX_INT_ID = 2_147_483_647;

/** 60, 90, …, 240 */
export const DURATIONS: readonly number[] = Array.from(
  { length: (MAX_DURATION_MINUTES - MIN_DURATION_MINUTES) / SLOT_MINUTES + 1 },
  (_, i) => MIN_DURATION_MINUTES + i * SLOT_MINUTES,
);

export const DEFAULT_DURATION = MIN_DURATION_MINUTES;

// Đặt định kỳ (api/src/modules/recurring/recurring.schema.ts, parity recurring TC-103)
export const RECURRING_MIN_WEEKS = 2;
export const RECURRING_MAX_WEEKS = 12;
export const RECURRING_DEFAULT_WEEKS = 4;
export const ACTIVE_RECURRING_LIMIT = 3;
/** Chuỗi TẠO trong 24 giờ / khách, gồm chuỗi đã huỷ (C-1, design 2.12). Chỉ dùng trong câu báo. */
export const DAILY_RECURRING_LIMIT = 5;
export const DAILY_RECURRING_WINDOW_HOURS = 24;
export const WEEKS_INVALID_MESSAGE = "Số tuần từ 2 đến 12";

/** 2, 3, …, 12 (ô chọn số tuần). */
export const RECURRING_WEEK_OPTIONS: readonly number[] = Array.from(
  { length: RECURRING_MAX_WEEKS - RECURRING_MIN_WEEKS + 1 },
  (_, i) => RECURRING_MIN_WEEKS + i,
);

/** Giờ bắt đầu theo mốc 30 phút "HH:00" / "HH:30" (00:00 … 23:30). */
export const START_PATTERN = /^([01]\d|2[0-3]):(00|30)$/;

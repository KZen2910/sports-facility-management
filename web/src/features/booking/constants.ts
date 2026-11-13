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

/** Giờ bắt đầu theo mốc 30 phút "HH:00" / "HH:30" (00:00 … 23:30). */
export const START_PATTERN = /^([01]\d|2[0-3]):(00|30)$/;

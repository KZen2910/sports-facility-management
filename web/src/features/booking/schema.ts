import { z } from "zod";
import { isBrowseDate } from "@/features/browse/dates";
import {
  MAX_DURATION_MINUTES,
  MAX_INT_ID,
  MIN_DURATION_MINUTES,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
  START_PATTERN,
  WEEKS_INVALID_MESSAGE,
} from "./constants";

// Lựa chọn trên form đặt sân (design booking 4.3). Cùng hằng số với API (booking.schema.ts) – test
// parity booking.parity.test.ts. Ngày phụ thuộc "bây giờ" nên schema được dựng theo `now`.

export const bookingFormSchema = (now: Date = new Date()) =>
  z.object({
    courtId: z.number().int().positive().max(MAX_INT_ID),
    date: z.string().refine((d) => isBrowseDate(d, now), "Chỉ đặt được từ hôm nay đến 13 ngày tới"),
    start: z.string().regex(START_PATTERN, "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)"),
    duration: z
      .number()
      .int()
      .min(MIN_DURATION_MINUTES, "Mỗi lần đặt từ 1 đến 4 giờ")
      .max(MAX_DURATION_MINUTES, "Mỗi lần đặt từ 1 đến 4 giờ")
      .multipleOf(SLOT_MINUTES, "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)"),
  });

/** Đặt định kỳ: như đặt một lần (ngày = ngày bắt đầu) + số tuần (design recurring-booking 4.6). */
export const recurringFormSchema = (now: Date = new Date()) =>
  bookingFormSchema(now).extend({
    weeks: z
      .number({ error: WEEKS_INVALID_MESSAGE })
      .int(WEEKS_INVALID_MESSAGE)
      .min(RECURRING_MIN_WEEKS, WEEKS_INVALID_MESSAGE)
      .max(RECURRING_MAX_WEEKS, WEEKS_INVALID_MESSAGE),
  });

export type BookingFormValues = z.infer<ReturnType<typeof bookingFormSchema>>;

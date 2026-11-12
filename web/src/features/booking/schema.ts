import { z } from "zod";
import { isBrowseDate } from "@/features/browse/dates";
import {
  MAX_DURATION_MINUTES,
  MAX_INT_ID,
  MIN_DURATION_MINUTES,
  SLOT_MINUTES,
  START_PATTERN,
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

export type BookingFormValues = z.infer<ReturnType<typeof bookingFormSchema>>;

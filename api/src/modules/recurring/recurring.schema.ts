import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import { checkSlot, slotFields } from "../bookings/booking.schema";

// Dữ liệu gửi lên của đặt định kỳ (design recurring-booking 2.1).
// Buổi đầu dùng lại slotFields + checkSlot của đặt một lần. Thứ trong tuần, giờ bắt đầu / kết thúc,
// ngày bắt đầu của chuỗi luôn suy ra từ startAt / endAt theo giờ VN [Q16]; giá, trạng thái, userId,
// recurringId không bao giờ lấy từ request (BR-02). Trường lạ bị Zod bỏ.

export const RECURRING_MIN_WEEKS = 2;
export const RECURRING_MAX_WEEKS = 12;
export const RECURRING_DEFAULT_WEEKS = 4; // chỉ web dùng làm mặc định
export const ACTIVE_RECURRING_LIMIT = 3; // [Q3]
// Chống giữ sân hàng loạt (review bảo mật C-1, phương án B, ADR-0010):
export const VENUE_ACTIVE_RECURRING_LIMIT = 1; // chuỗi đang hoạt động / khách / CỤM SÂN
export const DAILY_RECURRING_LIMIT = 5; // chuỗi TẠO trong 24 giờ / khách (gồm chuỗi đã huỷ)
export const DAILY_RECURRING_WINDOW_HOURS = 24;

export const RECURRING_MESSAGES = {
  weeksInvalid: "Số tuần từ 2 đến 12",
  totalInvalid: "Tổng tiền không hợp lệ",
} as const;

// Body (POST): số nguyên JSON 2..12. "4", 2.5, 1, 13 → 400 weeksInvalid
const weeksBody = z
  .number({ error: RECURRING_MESSAGES.weeksInvalid })
  .int(RECURRING_MESSAGES.weeksInvalid)
  .min(RECURRING_MIN_WEEKS, RECURRING_MESSAGES.weeksInvalid)
  .max(RECURRING_MAX_WEEKS, RECURRING_MESSAGES.weeksInvalid);

// Query (xem trước): chuỗi chỉ gồm chữ số (không z.coerce – cùng lý do booking Q-QA-04: nó nhận
// "1e1", " 4", mảng…) → số → 2..12. "08" = 8.
const weeksQuery = z
  .string({ error: RECURRING_MESSAGES.weeksInvalid })
  .regex(/^\d+$/, RECURRING_MESSAGES.weeksInvalid)
  .transform(Number)
  .pipe(weeksBody);

// GET /api/recurring-bookings/preview (validate(…, "query"))
export const recurringPreviewQuerySchema = z
  .object({ ...slotFields, weeks: weeksQuery })
  .superRefine(checkSlot);

// POST /api/recurring-bookings
export const createRecurringSchema = z
  .object({
    ...slotFields,
    weeks: weeksBody,
    // [Q14] Tổng chuỗi khách đã thấy ở xem trước. Tuỳ chọn (thiếu → không kiểm), web luôn gửi.
    // Không số 0 ở đầu; tối đa 14 chữ số (12 buổi × DECIMAL(12,0) có thể vượt 12 chữ số).
    // Service so bằng Decimal.equals, không so chuỗi.
    expectedTotal: z
      .string({ error: RECURRING_MESSAGES.totalInvalid })
      .regex(/^(0|[1-9]\d{0,13})$/, RECURRING_MESSAGES.totalInvalid)
      .optional(),
  })
  .superRefine(checkSlot);

// /api/me/recurring-bookings/:id
export const recurringIdParamSchema = z.object({ id: positiveIntId });

export type RecurringPreviewQuery = z.infer<typeof recurringPreviewQuerySchema>;
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;
export type RecurringIdParam = z.infer<typeof recurringIdParamSchema>;

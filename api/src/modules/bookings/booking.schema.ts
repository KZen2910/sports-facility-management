import { z } from "zod";
import { MAX_INT_ID } from "../../lib/commonSchemas";
import { SLOT_MINUTES } from "../browse/browse.calc";
import { MAX_DAYS_AHEAD } from "../browse/browse.schema";

// Dữ liệu gửi lên của đặt sân và báo giá (design booking 2.1).
// Chỉ nhận những trường khách được phép gửi. Giá, trạng thái, userId do server tự tính / lấy từ
// phiên, không bao giờ lấy từ body (BR-09): trường lạ bị Zod bỏ.

// Hằng số dùng chung (web dùng cùng giá trị, test parity booking TC-124)
export const MIN_DURATION_MINUTES = 60;
export const MAX_DURATION_MINUTES = 240;
export const UPCOMING_BOOKING_LIMIT = 10;
export { MAX_DAYS_AHEAD, SLOT_MINUTES };

export const BOOKING_MESSAGES = {
  idInvalid: "Mã không hợp lệ",
  instantInvalid: "Thời điểm không hợp lệ (cần ISO 8601 có múi giờ)",
  endAfterStart: "Giờ kết thúc phải sau giờ bắt đầu",
  slotMark: "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)",
  priceInvalid: "Giá không hợp lệ",
} as const;

// ISO 8601 BẮT BUỘC có múi giờ ("Z" hoặc "+07:00") [TL-12]. Không dùng z.coerce.date: nó nhận cả
// số mili giây, "2026", "2026-11-13" (hiểu theo giờ máy chủ). Zod kiểm cả ngày có thật (02-30 sai).
const isoInstant = z.iso
  .datetime({ offset: true, error: BOOKING_MESSAGES.instantInvalid })
  .transform((s) => new Date(s));

// [Q-QA-04] KHÔNG dùng z.coerce.number() (nó đổi true → 1, [5] → 5, "0x10" → 16, "1e1" → 10,
// " 5 " → 5). Chỉ nhận số nguyên dương hoặc chuỗi chỉ gồm chữ số; body "5" vẫn nhận (cùng schema
// với query / params). Vượt INT của MySQL → 400, không để Prisma báo lỗi 500.
export const positiveIntId = z
  .union(
    [
      z.number(),
      z
        .string()
        .regex(/^\d+$/)
        .transform((s) => Number(s)),
    ],
    { error: BOOKING_MESSAGES.idInvalid },
  )
  .pipe(
    z
      .number()
      .int(BOOKING_MESSAGES.idInvalid)
      .positive(BOOKING_MESSAGES.idInvalid)
      .max(MAX_INT_ID, BOOKING_MESSAGES.idInvalid),
  );

const SLOT_MS = SLOT_MINUTES * 60_000;

// Mốc 30 phút: giây, mili giây bằng 0 và phút ∈ {0, 30}. VN là +07:00 (lệch nguyên giờ) nên mốc
// 30 phút giờ VN trùng mốc UTC; "…+05:45" bị chặn đúng.
export const on30MinuteMark = (d: Date): boolean => d.getTime() % SLOT_MS === 0;

type Slot = { startAt: Date; endAt: Date };

// [Q-QA-03] kiểm CẢ startAt và endAt (BR-02): sai mốc → 400 tại field tương ứng. Thời lượng
// 59 / 75 / 241 phút vì thế dừng ở đây (endAt sai mốc); bội 30 ngoài 60–240 để service báo 422.
const checkSlot = (v: Slot, ctx: z.RefinementCtx) => {
  // Zod 4 vẫn chạy superRefine của object khi một field đã lỗi (giá trị lúc đó chưa phải Date):
  // field sai đã có issue riêng, không kiểm tiếp.
  if (!(v.startAt instanceof Date) || !(v.endAt instanceof Date)) return;
  if (v.endAt <= v.startAt) {
    ctx.addIssue({ code: "custom", path: ["endAt"], message: BOOKING_MESSAGES.endAfterStart });
  }
  if (!on30MinuteMark(v.startAt)) {
    ctx.addIssue({ code: "custom", path: ["startAt"], message: BOOKING_MESSAGES.slotMark });
  }
  if (!on30MinuteMark(v.endAt)) {
    ctx.addIssue({ code: "custom", path: ["endAt"], message: BOOKING_MESSAGES.slotMark });
  }
};

const slotFields = { courtId: positiveIntId, startAt: isoInstant, endAt: isoInstant };

// GET /api/bookings/quote (validate(…, "query")): cùng quy tắc với POST
export const bookingSlotSchema = z.object(slotFields).superRefine(checkSlot);
export const quoteQuerySchema = bookingSlotSchema;

// POST /api/bookings
export const createBookingSchema = z
  .object({
    ...slotFields,
    // [Q8] Tổng khách đã thấy ở báo giá. Tuỳ chọn [TL-1]: thiếu → không kiểm.
    // [Q-QA-05] Không số 0 ở đầu ("0300000" → 400), tối đa 12 chữ số (DECIMAL(12, 0)).
    // Service so bằng Decimal.equals, không so chuỗi.
    expectedPrice: z
      .string({ error: BOOKING_MESSAGES.priceInvalid })
      .regex(/^(0|[1-9]\d{0,11})$/, BOOKING_MESSAGES.priceInvalid)
      .optional(),
  })
  .superRefine(checkSlot);

// GET /api/courts/:id/booking-context
export const courtIdParamSchema = z.object({ id: positiveIntId });

export type BookingSlotInput = z.infer<typeof bookingSlotSchema>;
export type QuoteQuery = z.infer<typeof quoteQuerySchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type CourtIdParam = z.infer<typeof courtIdParamSchema>;

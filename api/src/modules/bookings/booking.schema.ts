import { z } from "zod";
import { COMMON_MESSAGES, positiveIntId } from "../../lib/commonSchemas";
import { SLOT_MINUTES } from "../browse/browse.calc";
import { MAX_DAYS_AHEAD } from "../browse/browse.schema";

// Dữ liệu gửi lên của đặt sân và báo giá (design booking 2.1).
// Chỉ nhận những trường khách được phép gửi. Giá, trạng thái, userId do server tự tính / lấy từ
// phiên, không bao giờ lấy từ body (BR-09): trường lạ bị Zod bỏ.

// Hằng số dùng chung (web dùng cùng giá trị, test parity booking TC-124)
export const MIN_DURATION_MINUTES = 60;
export const MAX_DURATION_MINUTES = 240;
// Độ dài TỐI ĐA của mọi đơn ĐÃ LƯU trong DB (ADR-0010, review recurring-booking). Khác
// MAX_DURATION_MINUTES (luật nhận đơn MỚI): các câu đọc dùng cận dưới thừa
// `start_at > from − MAX_STORED_BOOKING_MINUTES` (booking.overlap.ts, tab "Sắp tới" của
// booking.mine.service.ts) – chỉ đúng khi KHÔNG có đơn nào dài hơn số này. Vì đơn cũ vẫn nằm trong
// DB, hằng số này CHỈ ĐƯỢC TĂNG: giảm MAX_DURATION_MINUTES là đủ để siết luật đặt mới; tăng
// MAX_DURATION_MINUTES thì phải tăng số này trước (test MAX_STORED >= MAX_DURATION).
export const MAX_STORED_BOOKING_MINUTES = 240;
export const UPCOMING_BOOKING_LIMIT = 10;
export { MAX_DAYS_AHEAD, SLOT_MINUTES };

export const BOOKING_MESSAGES = {
  idInvalid: COMMON_MESSAGES.idInvalid,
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

const SLOT_MS = SLOT_MINUTES * 60_000;

// Mốc 30 phút: giây, mili giây bằng 0 và phút ∈ {0, 30}. VN là +07:00 (lệch nguyên giờ) nên mốc
// 30 phút giờ VN trùng mốc UTC; "…+05:45" bị chặn đúng.
export const on30MinuteMark = (d: Date): boolean => d.getTime() % SLOT_MS === 0;

type Slot = { startAt: Date; endAt: Date };

// [Q-QA-03] kiểm CẢ startAt và endAt (BR-02): sai mốc → 400 tại field tương ứng. Thời lượng
// 59 / 75 / 241 phút vì thế dừng ở đây (endAt sai mốc); bội 30 ngoài 60–240 để service báo 422.
export const checkSlot = (v: Slot, ctx: z.RefinementCtx) => {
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

// slotFields + checkSlot dùng lại cho buổi đầu của đặt định kỳ (recurring.schema.ts, design
// recurring-booking 2.1): cùng quy tắc courtId / ISO có múi giờ / mốc 30 phút.
export const slotFields = { courtId: positiveIntId, startAt: isoInstant, endAt: isoInstant };

// GET /api/bookings/quote (validate(…, "query")): cùng quy tắc với POST
export const bookingSlotSchema = z.object(slotFields).superRefine(checkSlot);
export const quoteQuerySchema = bookingSlotSchema;

// Giá kỳ vọng (VND): chuỗi số nguyên, không số 0 ở đầu ("0300000" → 400), tối đa 12 chữ số
// (DECIMAL(12, 0)). Dùng chung với dời đơn (adminMove.schema).
export const EXPECTED_PRICE_REGEX = /^(0|[1-9]\d{0,11})$/;

// POST /api/bookings
export const createBookingSchema = z
  .object({
    ...slotFields,
    // [Q8] Tổng khách đã thấy ở báo giá. Tuỳ chọn [TL-1]: thiếu → không kiểm.
    // [Q-QA-05] Không số 0 ở đầu ("0300000" → 400), tối đa 12 chữ số (DECIMAL(12, 0)).
    // Service so bằng Decimal.equals, không so chuỗi.
    expectedPrice: z
      .string({ error: BOOKING_MESSAGES.priceInvalid })
      .regex(EXPECTED_PRICE_REGEX, BOOKING_MESSAGES.priceInvalid)
      .optional(),
  })
  .superRefine(checkSlot);

export type BookingSlotInput = z.infer<typeof bookingSlotSchema>;
export type QuoteQuery = z.infer<typeof quoteQuerySchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

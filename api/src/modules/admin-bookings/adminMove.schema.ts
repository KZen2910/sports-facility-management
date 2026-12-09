import { z } from "zod";
import { BookingStatus } from "../../generated/prisma/enums";
import { positiveIntId } from "../../lib/commonSchemas";
import { BOOKING_MESSAGES, EXPECTED_PRICE_REGEX, slotFields } from "../bookings/booking.schema";
import { isOnMoveStep } from "../bookings/booking.move.rules";
import { dateString } from "./adminBookings.schema";

// Dữ liệu gửi lên của dời đơn / hoàn tác / xem lựa chọn dời (design admin-calendar-dnd 2.3–2.5,
// BR-09). z.object bỏ trường lạ: endAt, userId, status, totalPrice gửi kèm đều bị bỏ – máy chủ tự
// tính endAt, giá; hoàn tác chỉ nhận moveId (đích lấy từ booking_moves).

export const MOVE_MESSAGES = {
  stepInvalid: "Giờ bắt đầu theo mốc 30 phút (ví dụ 18:00, 18:30)",
  priceInvalid: BOOKING_MESSAGES.priceInvalid,
  statusInvalid: "Trạng thái không hợp lệ",
  bodyInvalid: "Dữ liệu không hợp lệ",
} as const;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

// Cùng quy tắc `expectedPrice` của booking.schema: chuỗi số nguyên, không số 0 ở đầu, ≤ 12 chữ số
export const expectedPriceSchema = z
  .string({ error: MOVE_MESSAGES.priceInvalid })
  .regex(EXPECTED_PRICE_REGEX, MOVE_MESSAGES.priceInvalid);

// POST /api/admin/bookings/:id/move
export const moveBodySchema = z.preprocess(
  (v) => (isPlainObject(v) ? v : {}),
  z.object({
    courtId: positiveIntId, // sân đích
    // ISO có múi giờ (slotFields.startAt); phút VN chia hết 30, giây = 0
    startAt: slotFields.startAt.refine(isOnMoveStep, MOVE_MESSAGES.stepInvalid),
    expectedPrice: expectedPriceSchema, // giá web đã hiển thị (ADR-0007)
    // Trạng thái web đã thấy (BR-08): máy chủ so sau khi khoá dòng
    expected: z.object({
      courtId: positiveIntId,
      startAt: slotFields.startAt,
      status: z.enum(BookingStatus, { error: MOVE_MESSAGES.statusInvalid }),
    }),
  }),
);

// POST /api/admin/bookings/:id/move/undo
export const undoBodySchema = z.preprocess(
  (v) => (isPlainObject(v) ? v : {}),
  z.object({ moveId: positiveIntId }),
);

// GET /api/admin/bookings/:id/move-options
export const moveOptionsQuerySchema = z.object({
  date: dateString,
  courtId: positiveIntId.optional(),
});

export type MoveBody = z.infer<typeof moveBodySchema>;
export type UndoBody = z.infer<typeof undoBodySchema>;
export type MoveOptionsQuery = z.infer<typeof moveOptionsQuerySchema>;

import { z } from "zod";
import { BookingStatus } from "../../generated/prisma/enums";
import { positiveIntId } from "../../lib/commonSchemas";
import { toNfc } from "../../lib/zodText";
import { isRealDateString } from "../../utils/time";
import { rangeDays } from "./adminBookings.view";

// Dữ liệu gửi lên của các route /api/admin/bookings, /api/admin/recurring-bookings,
// /api/admin/calendar (design admin-bookings 2.1). z.object bỏ trường lạ: status, cancelledBy,
// cancelledById, userId, totalPrice gửi kèm body huỷ đều bị bỏ (BR-02). API nghiêm: tham số sai →
// 400 kể cả khi có id / recurringId (Q-QA-01); web lọc mềm trước khi gọi.

export const ADMIN_BOOKINGS_MESSAGES = {
  dateInvalid: "Ngày không hợp lệ",
  toBeforeFrom: "Ngày kết thúc phải từ ngày bắt đầu trở đi",
  rangeTooLong: "Chỉ xem tối đa 92 ngày một lần",
  courtWithoutVenue: "Chọn cụm sân trước khi chọn sân",
  statusInvalid: "Trạng thái không hợp lệ",
  sortInvalid: "Sắp xếp không hợp lệ",
  pageInvalid: "Trang không hợp lệ",
  searchInvalid: "Từ khoá tìm kiếm không hợp lệ",
  searchTooShort: "Nhập ít nhất 2 ký tự",
  searchTooLong: "Tối đa 100 ký tự",
  reasonInvalidChars: "Lý do huỷ chứa ký tự không hợp lệ",
} as const;

// Q-QA-05: chỉ nhận ngày người dùng GỬI LÊN trong 2000-01-01..2099-12-31 (so chuỗi yyyy-MM-dd).
// Ngày API tự tính (to = from + 6, from = to − 6, weekStart) được phép vượt khoảng (Q-QA-09).
export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2099-12-31";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isAdminDate = (d: string): boolean =>
  DATE_PATTERN.test(d) && isRealDateString(d) && d >= MIN_DATE && d <= MAX_DATE;

const dateString = z
  .string({ error: ADMIN_BOOKINGS_MESSAGES.dateInvalid })
  .refine(isAdminDate, ADMIN_BOOKINGS_MESSAGES.dateInvalid);

// Q-QA-08: NFC + trim + gộp mọi khoảng trắng liên tiếp thành một dấu cách, RỒI mới kiểm 2..100.
// Web dùng CÙNG logic (lib/validation/admin-bookings.ts).
export const normalizeSearch = (s: string): string => toNfc(s).replace(/\s+/g, " ");

// Q-QA-04: độ dài lý do = normalizeReason(s).length (đơn vị UTF-16 sau NFC). Xuống dòng, tab gộp
// thành một dấu cách (một dòng văn bản thuần, TL-7). Web dùng CÙNG hàm cho bộ đếm "n/300".
export const normalizeReason = (s: string): string =>
  s.normalize("NFC").trim().replace(/\s+/g, " ");

export const ADMIN_BOOKING_SORTS = ["start_asc", "start_desc"] as const; // [Q6] (TL-11)
export type AdminBookingSort = (typeof ADMIN_BOOKING_SORTS)[number];
export const MAX_RANGE_DAYS = 92; // [Q9] tính cả hai đầu
export const ADMIN_PAGE_SIZE = 20;
export const MAX_PAGE = 1000;
// Chuỗi chỉ gồm chữ số 1..MAX_PAGE, như myBookingsQuerySchema (không z.coerce: "1e1", " 1" → 400)
const pageSchema = z
  .string({ error: ADMIN_BOOKINGS_MESSAGES.pageInvalid })
  .regex(/^\d+$/, ADMIN_BOOKINGS_MESSAGES.pageInvalid)
  .transform(Number)
  .pipe(
    z
      .number()
      .int(ADMIN_BOOKINGS_MESSAGES.pageInvalid)
      .min(1, ADMIN_BOOKINGS_MESSAGES.pageInvalid)
      .max(MAX_PAGE, ADMIN_BOOKINGS_MESSAGES.pageInvalid),
  )
  .default(1);

const searchSchema = z
  .string({ error: ADMIN_BOOKINGS_MESSAGES.searchInvalid })
  .transform(normalizeSearch)
  .pipe(
    z
      .string()
      .min(2, ADMIN_BOOKINGS_MESSAGES.searchTooShort)
      .max(100, ADMIN_BOOKINGS_MESSAGES.searchTooLong),
  );

// GET /api/admin/bookings – query
export const adminBookingsQuerySchema = z
  .object({
    from: dateString.optional(), // thiếu → hôm nay VN (service, theo `now`)
    to: dateString.optional(), // thiếu → from + 6; có to mà thiếu from → from = to − 6 (Q-QA-02)
    venueId: positiveIntId.optional(),
    courtId: positiveIntId.optional(), // có courtId mà thiếu venueId → 400 (TL-12)
    status: z.enum(BookingStatus, { error: ADMIN_BOOKINGS_MESSAGES.statusInvalid }).optional(),
    q: searchSchema.optional(),
    id: positiveIntId.optional(), // "Mã đơn" [Q8] – tên `id`, không phải `bookingId` (TL-1)
    recurringId: positiveIntId.optional(),
    sort: z
      .enum(ADMIN_BOOKING_SORTS, { error: ADMIN_BOOKINGS_MESSAGES.sortInvalid })
      .default("start_asc"),
    page: pageSchema,
  })
  // Chạy cả khi có id / recurringId (Q-QA-01). Chỉ có một đầu → khoảng luôn 7 ngày, không cần kiểm.
  .superRefine((v, ctx) => {
    if (v.from !== undefined && v.to !== undefined) {
      if (v.to < v.from) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: ADMIN_BOOKINGS_MESSAGES.toBeforeFrom,
        });
      } else if (rangeDays(v.from, v.to) > MAX_RANGE_DAYS) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: ADMIN_BOOKINGS_MESSAGES.rangeTooLong,
        });
      }
    }
    if (v.courtId !== undefined && v.venueId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["courtId"],
        message: ADMIN_BOOKINGS_MESSAGES.courtWithoutVenue,
      });
    }
  });

// Lý do huỷ BR-06 (Q-QA-04): normalizeReason, chặn \p{Cc} / \p{Cf} còn lại sau khi gộp khoảng
// trắng (NUL, khoảng trắng độ rộng 0, điều khiển hướng chữ – như họ tên), rồi 5..300 theo .length.
// Thiếu / sai kiểu / ngắn / dài → cùng một câu. Lưu giá trị đã chuẩn hoá.
export const REASON_MESSAGE = "Lý do huỷ cần từ 5 đến 300 ký tự";
export const REASON_MIN = 5;
export const REASON_MAX = 300;
const INVISIBLE_OR_CONTROL = /[\p{Cc}\p{Cf}]/u;

export const reasonSchema = z
  .string({ error: REASON_MESSAGE })
  .transform(normalizeReason)
  .pipe(
    z
      .string()
      // KHÔNG dùng .min / .max của Zod: Zod 4 đếm theo ký tự Unicode, Q-QA-04 chốt đếm `.length`
      // (đơn vị UTF-16, emoji ngoài BMP tính 2) – giống textarea.maxLength và bộ đếm "n/300" của web.
      .refine((s) => s.length >= REASON_MIN && s.length <= REASON_MAX, {
        message: REASON_MESSAGE,
        abort: true,
      })
      .refine((s) => !INVISIBLE_OR_CONTROL.test(s), ADMIN_BOOKINGS_MESSAGES.reasonInvalidChars),
  );

// Body huỷ hộ (một đơn và chuỗi). Không có body (undefined) → coi như {} để lỗi nằm ở trường
// `reason` (details.field = "reason"), không ở gốc.
export const cancelBodySchema = z.preprocess(
  (v) => (v === undefined || v === null ? {} : v),
  z.object({ reason: reasonSchema }, { error: REASON_MESSAGE }),
);

// :id của đơn / chuỗi: "abc", "0", "1.5", "1e3", " 1", > INT → 400
export const idParamSchema = z.object({ id: positiveIntId });

// GET /api/admin/calendar
export const calendarQuerySchema = z.object({
  venueId: positiveIntId, // bắt buộc; web chọn cụm mặc định (4.2)
  week: dateString.optional(), // thiếu → tuần chứa hôm nay VN; không phải Thứ Hai → lùi về Thứ Hai
});

export type AdminBookingsQuery = z.infer<typeof adminBookingsQuerySchema>;
export type CancelBody = z.infer<typeof cancelBodySchema>;
export type IdParam = z.infer<typeof idParamSchema>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;

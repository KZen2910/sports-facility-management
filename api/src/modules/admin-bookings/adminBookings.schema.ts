import { z } from "zod";
import { BookingStatus } from "../../generated/prisma/enums";
import {
  LIST_MESSAGES,
  MAX_LIST_PAGE,
  pageSchema,
  REASON_MESSAGE,
  REASON_MESSAGES,
  positiveIntId,
  reasonSchema,
  searchSchema,
} from "../../lib/commonSchemas";
import { collapseText } from "../../lib/zodText";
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
  pageInvalid: LIST_MESSAGES.pageInvalid,
  searchInvalid: LIST_MESSAGES.searchInvalid,
  searchTooShort: LIST_MESSAGES.searchTooShort,
  searchTooLong: LIST_MESSAGES.searchTooLong,
  reasonInvalidChars: REASON_MESSAGES.invalidChars,
} as const;

// Q-QA-05: chỉ nhận ngày người dùng GỬI LÊN trong 2000-01-01..2099-12-31 (so chuỗi yyyy-MM-dd).
// Ngày API tự tính (to = from + 6, from = to − 6, weekStart) được phép vượt khoảng (Q-QA-09).
export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2099-12-31";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isAdminDate = (d: string): boolean =>
  DATE_PATTERN.test(d) && isRealDateString(d) && d >= MIN_DATE && d <= MAX_DATE;

export const dateString = z
  .string({ error: ADMIN_BOOKINGS_MESSAGES.dateInvalid })
  .refine(isAdminDate, ADMIN_BOOKINGS_MESSAGES.dateInvalid);

// Q-QA-08 (ô "Khách") và Q-QA-04 (lý do huỷ) dùng CÙNG một phép chuẩn hoá: collapseText (NFC + trim
// + gộp mọi khoảng trắng liên tiếp, kể cả xuống dòng, thành một dấu cách), RỒI mới kiểm độ dài. Hai
// tên giữ làm bí danh cho dễ đọc ở chỗ dùng. Web dùng CÙNG logic (lib/validation/admin-bookings.ts).
// Độ dài lý do = normalizeReason(s).length (đơn vị UTF-16 sau NFC) – bộ đếm "n/300" của web
// (normalizeReason ở lib/commonSchemas.ts).
export const normalizeSearch = collapseText;

export const ADMIN_BOOKING_SORTS = ["start_asc", "start_desc"] as const; // [Q6] (TL-11)
export type AdminBookingSort = (typeof ADMIN_BOOKING_SORTS)[number];
export const MAX_RANGE_DAYS = 92; // [Q9] tính cả hai đầu
export const ADMIN_PAGE_SIZE = 20;
export const MAX_PAGE = MAX_LIST_PAGE;
// pageSchema / searchSchema dùng chung với people (lib/commonSchemas, people BE-4): cùng quy tắc, cùng
// câu thông báo như trước khi chuyển.

export const sortSchema = z
  .enum(ADMIN_BOOKING_SORTS, { error: ADMIN_BOOKINGS_MESSAGES.sortInvalid })
  .default("start_asc");

// Bộ lọc dùng chung của danh sách đơn và file xuất Excel (excel-export 2.3): cùng validator, cùng quy
// tắc. Sửa ở đây là sửa cho cả hai.
export const bookingFilterShape = {
  venueId: positiveIntId.optional(),
  courtId: positiveIntId.optional(), // có courtId mà thiếu venueId → 400 (TL-12)
  status: z.enum(BookingStatus, { error: ADMIN_BOOKINGS_MESSAGES.statusInvalid }).optional(),
  q: searchSchema.optional(),
};

// Kiểm chéo: to ≥ from, tối đa MAX_RANGE_DAYS ngày (câu `rangeMessage` khác nhau giữa "xem" và "xuất"),
// courtId cần venueId. Chỉ có một đầu → khoảng luôn 7 ngày, không cần kiểm.
export const refineBookingFilters =
  (rangeMessage: string) =>
  (
    v: { from?: string | undefined; to?: string | undefined; venueId?: number; courtId?: number },
    ctx: z.RefinementCtx,
  ) => {
    if (v.from !== undefined && v.to !== undefined) {
      if (v.to < v.from) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: ADMIN_BOOKINGS_MESSAGES.toBeforeFrom,
        });
      } else if (rangeDays(v.from, v.to) > MAX_RANGE_DAYS) {
        ctx.addIssue({ code: "custom", path: ["to"], message: rangeMessage });
      }
    }
    if (v.courtId !== undefined && v.venueId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["courtId"],
        message: ADMIN_BOOKINGS_MESSAGES.courtWithoutVenue,
      });
    }
  };

// GET /api/admin/bookings – query
export const adminBookingsQuerySchema = z
  .object({
    from: dateString.optional(), // thiếu → hôm nay VN (service, theo `now`)
    to: dateString.optional(), // thiếu → from + 6; có to mà thiếu from → from = to − 6 (Q-QA-02)
    ...bookingFilterShape,
    id: positiveIntId.optional(), // "Mã đơn" [Q8] – tên `id`, không phải `bookingId` (TL-1)
    recurringId: positiveIntId.optional(),
    // people Q8: mọi đơn của một khách, bỏ khoảng ngày; đi cùng recurringId → AND (Q-QA-04)
    customerId: positiveIntId.optional(),
    sort: sortSchema,
    page: pageSchema,
  })
  // Chạy cả khi có id / recurringId (Q-QA-01)
  .superRefine(refineBookingFilters(ADMIN_BOOKINGS_MESSAGES.rangeTooLong));

// Lý do huỷ BR-06: reasonSchema và các hằng nằm ở lib/commonSchemas.ts (dùng chung với people –
// review code 2026-11-24); export lại cho nơi gọi cũ và web parity.
export {
  REASON_MAX,
  REASON_MESSAGE,
  REASON_MIN,
  normalizeReason,
  reasonSchema,
  visibleLength,
} from "../../lib/commonSchemas";

// Body huỷ hộ (một đơn và chuỗi). Không phải object JSON (không có body, null, mảng `[]` – BUG-03)
// → coi như {} để lỗi nằm ở trường `reason` (details.field = "reason"), không ở gốc. express.json
// (strict) đã từ chối chuỗi / số ở gốc trước khi tới đây.
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const cancelBodySchema = z.preprocess(
  (v) => (isPlainObject(v) ? v : {}),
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

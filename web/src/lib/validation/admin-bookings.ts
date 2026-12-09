import { z } from "zod";
import { BOOKING_STATUSES } from "@/features/admin-bookings/types";
import { MOVE_WINDOW_DAYS } from "@/features/admin-bookings/move";
import { addDays, isRealDate } from "@/features/browse/dates";

// Kiểm tra dữ liệu của /admin/bookings, /admin/calendar (design admin-bookings 2.1, 4.1, 4.3). Chép
// CÙNG logic với api/src/modules/admin-bookings/adminBookings.schema.ts – test parity
// (admin-bookings.parity.test.ts) chạy cùng bộ ca biên qua hai phía.
//   - Ngày người dùng nhập chỉ nhận 2000-01-01..2099-12-31 (Q-QA-05).
//   - Ô "Khách": NFC + trim + gộp khoảng trắng RỒI mới kiểm 2..100 (Q-QA-08).
//   - Lý do huỷ: đếm `.length` (đơn vị UTF-16) sau normalizeReason, không dùng .min/.max của Zod 4
//     (Zod đếm theo ký tự Unicode: "🏸" là 1 với Zod nhưng .length = 2) – design 2.10, Q-QA-04.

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
  idInvalid: "Mã không hợp lệ",
  reasonInvalidChars: "Lý do huỷ chứa ký tự không hợp lệ",
} as const;

export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2099-12-31";
export const MAX_RANGE_DAYS = 92;
export const MAX_INT_ID = 2_147_483_647;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;

/** Ngày "yyyy-MM-dd" có thật, trong 2000-01-01..2099-12-31 (so chuỗi, như API). */
export const isAdminDate = (d: string): boolean => isRealDate(d) && d >= MIN_DATE && d <= MAX_DATE;

/** Số ngày tính cả hai đầu: ("2026-11-23", "2027-02-22") → 92. */
export const rangeDays = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** Chỉ có "Đến ngày" → "Từ ngày" = to − 6 (Q-QA-02), giống resolveRange của API. */
export const fromOfTo = (to: string): string => addDays(to, -6);

/**
 * Một dòng văn bản thuần: NFC + trim + gộp mọi khoảng trắng liên tiếp (kể cả xuống dòng) thành một
 * dấu cách – giống `collapseText` của API (api/src/lib/zodText.ts).
 */
export const collapseText = (s: string): string => s.normalize("NFC").trim().replace(/\s+/g, " ");

/** Ô "Khách" (Q-QA-08): bí danh của collapseText. */
export const normalizeSearch = collapseText;

/** Lý do huỷ (Q-QA-04): bí danh của collapseText; `.length` của kết quả là bộ đếm "n/300". */
export const normalizeReason = collapseText;

/** Chuỗi "Mã đơn" / id: chỉ chữ số, 1..MAX_INT (như positiveIntId của API). */
export const isPositiveIntString = (s: string): boolean =>
  /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= MAX_INT_ID;

/** Ô "Khách" (đã chuẩn hoá) hợp lệ: 2..100 ký tự Unicode – cùng cách đếm .min/.max của Zod ở API. */
export const searchSchema = z
  .string()
  .min(SEARCH_MIN, ADMIN_BOOKINGS_MESSAGES.searchTooShort)
  .max(SEARCH_MAX, ADMIN_BOOKINGS_MESSAGES.searchTooLong);

// --- Form bộ lọc (design 4.1) --------------------------------------------------------------------
// Mọi ô là chuỗi; "" = không lọc theo ô đó. Ô chọn (cụm, sân, trạng thái) chỉ cho chọn giá trị đúng.

const optionalDate = z
  .string()
  .refine((v) => v === "" || isAdminDate(v), ADMIN_BOOKINGS_MESSAGES.dateInvalid);

export const bookingFilterFormSchema = z
  .object({
    from: optionalDate,
    to: optionalDate,
    venueId: z.string(),
    courtId: z.string(),
    // "" = mọi trạng thái; ô chọn chỉ có 4 giá trị đúng, giá trị lạ (sửa DOM) → câu của API
    status: z.union([z.literal(""), z.enum(BOOKING_STATUSES)], {
      error: ADMIN_BOOKINGS_MESSAGES.statusInvalid,
    }),
    // Ô trống → không lọc; có chữ (kể cả chỉ khoảng trắng) → chuẩn hoá rồi kiểm 2..100 như API
    q: z.string().superRefine((raw, ctx) => {
      if (raw === "") return;
      const parsed = searchSchema.safeParse(normalizeSearch(raw));
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", message: parsed.error.issues[0].message });
      }
    }),
    id: z.string().refine((v) => v.trim() === "" || isPositiveIntString(v.trim()), {
      message: ADMIN_BOOKINGS_MESSAGES.idInvalid,
    }),
  })
  .superRefine((v, ctx) => {
    if (v.from !== "" && v.to !== "" && isAdminDate(v.from) && isAdminDate(v.to)) {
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
    if (v.courtId !== "" && v.venueId === "") {
      ctx.addIssue({
        code: "custom",
        path: ["courtId"],
        message: ADMIN_BOOKINGS_MESSAGES.courtWithoutVenue,
      });
    }
  });

export type BookingFilterFormValues = z.input<typeof bookingFilterFormSchema>;

// --- Lý do huỷ (BR-06, Q-QA-04) ------------------------------------------------------------------

export const REASON_MESSAGE = "Lý do huỷ cần từ 5 đến 300 ký tự";
export const REASON_MIN = 5;
export const REASON_MAX = 300;
// Như API (BUG-02, review T-3): \p{C} = Cc, Cf, Cs (surrogate lẻ), Co (dùng riêng), Cn (chưa gán,
// noncharacter); hoặc từ 4 dấu kết hợp liên tiếp ("Zalgo").
const INVALID_REASON_CHARS = /\p{C}|\p{M}{4,}/u;
const COMBINING_MARK = /\p{M}/gu;

/** Độ dài hiển thị ở bộ đếm "n/300": cùng cách đếm với API. */
export const reasonLength = (raw: string): number => normalizeReason(raw).length;

/** Độ dài không tính dấu kết hợp – mức tối thiểu 5 đếm theo số này (như API). */
export const visibleLength = (s: string): number => s.replace(COMBINING_MARK, "").length;

// Thứ tự kiểm giống API: 5..300 theo .length → ký tự không hợp lệ → ≥ 5 không tính dấu kết hợp.
export const reasonSchema = z
  .string({ error: REASON_MESSAGE })
  .transform(normalizeReason)
  .pipe(
    z
      .string()
      .refine((s) => s.length >= REASON_MIN && s.length <= REASON_MAX, {
        message: REASON_MESSAGE,
        abort: true,
      })
      .refine((s) => !INVALID_REASON_CHARS.test(s), {
        message: ADMIN_BOOKINGS_MESSAGES.reasonInvalidChars,
        abort: true,
      })
      .refine((s) => visibleLength(s) >= REASON_MIN, REASON_MESSAGE),
  );

export const cancelReasonFormSchema = z.object({ reason: reasonSchema });

export type CancelReasonFormValues = z.input<typeof cancelReasonFormSchema>;
/** Giá trị handleSubmit nhận (zodResolver trả kết quả đã parse): `reason` đã chuẩn hoá. */
export type CancelReasonFormOutput = z.output<typeof cancelReasonFormSchema>;

// --- Dời đơn (admin-calendar-dnd 4.3) -----------------------------------------------------------

export const MOVE_FORM_MESSAGES = {
  dateInvalid: "Ngày không hợp lệ",
  datePast: "Chỉ dời được từ hôm nay trở đi",
  dateTooFar: `Chỉ dời được tới tối đa ${MOVE_WINDOW_DAYS} ngày từ hôm nay`,
  courtRequired: "Chọn sân",
  startRequired: "Chọn giờ bắt đầu",
} as const;

/**
 * Form hộp "Dời đơn": ngày trong [hôm nay, hôm nay + MOVE_WINDOW_DAYS] (`today` = ngày VN theo giờ máy chủ; null
 * khi chưa biết thì để API kiểm), sân và giờ bắt đầu phải chọn. Máy chủ vẫn kiểm lại đủ BR-08.
 */
export const makeMoveFormSchema = (today: string | null, windowDays = MOVE_WINDOW_DAYS) =>
  z.object({
    date: z.string().superRefine((value, ctx) => {
      if (!isAdminDate(value)) {
        ctx.addIssue({ code: "custom", message: MOVE_FORM_MESSAGES.dateInvalid });
      } else if (today !== null && value < today) {
        ctx.addIssue({ code: "custom", message: MOVE_FORM_MESSAGES.datePast });
      } else if (today !== null && value > addDays(today, windowDays)) {
        ctx.addIssue({ code: "custom", message: MOVE_FORM_MESSAGES.dateTooFar });
      }
    }),
    courtId: z.string().min(1, MOVE_FORM_MESSAGES.courtRequired),
    startAt: z.string().min(1, MOVE_FORM_MESSAGES.startRequired),
  });

export type MoveFormValues = z.input<ReturnType<typeof makeMoveFormSchema>>;

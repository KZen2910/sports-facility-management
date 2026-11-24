import { z } from "zod";
import { collapseText } from "./zodText";

// Schema dùng chung cho các route quản trị (cụm sân, sân con, môn).

export const COMMON_MESSAGES = {
  idInvalid: "Mã không hợp lệ",
  isActiveInvalid: "Trạng thái không hợp lệ",
} as const;

// Giới hạn kiểu INT của MySQL: mã lớn hơn không thể tồn tại, trả 400 thay vì để Prisma báo lỗi
export const MAX_INT_ID = 2_147_483_647;

// `:id` trên đường dẫn của mọi route quản trị (cụm, sân con, môn).
export const idParamSchema = z.object({
  id: z.coerce
    .number({ error: COMMON_MESSAGES.idInvalid })
    .int(COMMON_MESSAGES.idInvalid)
    .positive(COMMON_MESSAGES.idInvalid)
    .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid),
});

// Body của các route /status (cụm, sân con, môn). Chỉ nhận boolean thật, không nhận "false", 0.
export const statusSchema = z.object({
  isActive: z.boolean({ error: COMMON_MESSAGES.isActiveInvalid }),
});

// [Q-QA-04] KHÔNG dùng z.coerce.number() (nó đổi true → 1, [5] → 5, "0x10" → 16, "1e1" → 10,
// " 5 " → 5). Chỉ nhận số nguyên dương hoặc chuỗi chỉ gồm chữ số; body "5" vẫn nhận (cùng schema
// với query / params). Vượt INT của MySQL → 400, không để Prisma báo lỗi 500. Dùng cho courtId của
// đặt sân / báo giá và `:id` của route công khai (design booking 2.1, 2.5).
export const positiveIntId = z
  .union(
    [
      z.number(),
      z
        .string()
        .regex(/^\d+$/)
        .transform((s) => Number(s)),
    ],
    { error: COMMON_MESSAGES.idInvalid },
  )
  .pipe(
    z
      .number()
      .int(COMMON_MESSAGES.idInvalid)
      .positive(COMMON_MESSAGES.idInvalid)
      .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid),
  );

// ----- Phân trang và ô tìm của danh sách quản trị (admin-bookings 2.1, people 2.2) -----
// Chuyển từ adminBookings.schema.ts sang đây (people BE-4) để hai module dùng CHUNG một quy tắc và
// một câu thông báo; admin-bookings giữ nguyên hành vi.

export const LIST_MESSAGES = {
  pageInvalid: "Trang không hợp lệ",
  searchInvalid: "Từ khoá tìm kiếm không hợp lệ",
  searchTooShort: "Nhập ít nhất 2 ký tự",
  searchTooLong: "Tối đa 100 ký tự",
} as const;

export const MAX_LIST_PAGE = 1000;

// Chuỗi chỉ gồm chữ số 1..MAX_LIST_PAGE, như myBookingsQuerySchema (không z.coerce: "1e1", " 1"
// → 400). Thiếu → 1.
export const pageSchema = z
  .string({ error: LIST_MESSAGES.pageInvalid })
  .regex(/^\d+$/, LIST_MESSAGES.pageInvalid)
  .transform(Number)
  .pipe(
    z
      .number()
      .int(LIST_MESSAGES.pageInvalid)
      .min(1, LIST_MESSAGES.pageInvalid)
      .max(MAX_LIST_PAGE, LIST_MESSAGES.pageInvalid),
  )
  .default(1);

// Ô tìm khách / người dùng: collapseText (NFC + trim + gộp khoảng trắng) RỒI mới kiểm 2..100 ký tự
// (admin-bookings Q-QA-08). Mảng (tham số lặp) → "Từ khoá tìm kiếm không hợp lệ".
export const searchSchema = z
  .string({ error: LIST_MESSAGES.searchInvalid })
  .transform(collapseText)
  .pipe(z.string().min(2, LIST_MESSAGES.searchTooShort).max(100, LIST_MESSAGES.searchTooLong));

// GET /api/courts/:id/booking-context
export const courtIdParamSchema = z.object({ id: positiveIntId });

export type IdParam = z.infer<typeof idParamSchema>;
export type StatusInput = z.infer<typeof statusSchema>;
export type CourtIdParam = z.infer<typeof courtIdParamSchema>;

// Lý do huỷ (admin-bookings BR-06, people ngừng kèm huỷ – Q-QA-04, BUG-02, review T-3). Thứ tự kiểm (mỗi bước dừng ở lỗi đầu tiên):
//   1. normalizeReason, rồi 5..300 theo `.length` (đơn vị UTF-16) → REASON_MESSAGE.
//   2. Ký tự không hợp lệ → "Lý do huỷ chứa ký tự không hợp lệ":
//      - \p{C} = Cc (điều khiển, NUL), Cf (ZWSP, RLO, U+00AD), Cs (nửa cặp surrogate lẻ – MySQL lưu
//        thành U+FFFD, khác chuỗi đã kiểm), Co (vùng dùng riêng), Cn (chưa gán / noncharacter U+FFFF);
//      - từ 4 dấu kết hợp (\p{M}) liên tiếp trở lên: chữ "Zalgo" tràn dòng. Sau NFC tiếng Việt không
//        còn dấu kết hợp; emoji có tối đa 2 (biến thể U+FE0F + keycap U+20E3) nên 4 là an toàn.
//   3. Ít nhất 5 đơn vị UTF-16 KHÔNG phải dấu kết hợp → REASON_MESSAGE: "abcd" + 1 dấu (.length 5)
//      chỉ hiện 4 chữ nên không đủ. Mức tối đa 300 vẫn đếm cả dấu (khớp VARCHAR(300) và bộ đếm "n/300").
// Thiếu / sai kiểu / ngắn / dài → cùng một câu. Lưu giá trị đã chuẩn hoá. Web chép cùng logic (TC-106).
// Lưu ý \p{Cn} theo bảng Unicode của engine JS: ký tự mới hơn bản Unicode của Node bị coi là "chưa gán".
export const REASON_MESSAGE = "Lý do huỷ cần từ 5 đến 300 ký tự";
export const REASON_MESSAGES = {
  length: REASON_MESSAGE,
  invalidChars: "Lý do huỷ chứa ký tự không hợp lệ",
} as const;
export const REASON_MIN = 5;
export const REASON_MAX = 300;
const INVALID_REASON_CHARS = /\p{C}|\p{M}{4,}/u;
const COMBINING_MARK = /\p{M}/gu;

// Độ dài không tính dấu kết hợp (bước 3)
export const visibleLength = (s: string): number => s.replace(COMBINING_MARK, "").length;

export const normalizeReason = collapseText;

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
      .refine((s) => !INVALID_REASON_CHARS.test(s), {
        message: REASON_MESSAGES.invalidChars,
        abort: true,
      })
      .refine((s) => visibleLength(s) >= REASON_MIN, REASON_MESSAGE),
  );

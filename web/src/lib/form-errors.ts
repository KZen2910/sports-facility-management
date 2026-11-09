import { isApiError } from "./api";
import { getErrorMessage, type ErrorMessages } from "./error-messages";

// Chuyển lỗi API của một form thành lỗi dưới từng ô hoặc thông báo chung phía trên form.
// Dùng chung cho mọi chức năng (auth, venues...).

export type FieldError<F extends string> = { field: F; message: string };

export type FormErrorResult<F extends string> = {
  /** Lỗi gắn vào từng ô. */
  fieldErrors: FieldError<F>[];
  /** Thông báo chung trên form; null khi mọi lỗi đã gắn được vào ô. */
  banner: string | null;
};

type Options<F extends string> = {
  fields: readonly F[];
  messages: ErrorMessages;
  /** Mã lỗi nghiệp vụ hiển thị dưới một ô cụ thể, ví dụ EMAIL_TAKEN → email. */
  fieldCodes?: Partial<Record<string, F>>;
  /** Mã lỗi được đọc `details` lên từng ô; mặc định FIELD_DETAIL_CODES. */
  detailCodes?: readonly string[];
};

/**
 * Mã lỗi API có `details` dạng `[{ field, message }]` với câu tiếng Việt cho người dùng:
 * 400 BAD_REQUEST (middleware validate) và 422 PRICE_OUTSIDE_OPENING_HOURS (bảng giá). Mã khác có
 * `details` (ví dụ 409 HOURS_CONFLICT_BOOKINGS `{ count }`) do màn hình tự xử lý; không đưa
 * `details` của mã lạ lên giao diện (review bảo mật L3).
 */
export const FIELD_DETAIL_CODES: readonly string[] = ["BAD_REQUEST", "PRICE_OUTSIDE_OPENING_HOURS"];

/**
 * Đọc `details` dạng `[{ field, message }]` (400 BAD_REQUEST, 422 PRICE_OUTSIDE_OPENING_HOURS...),
 * chỉ giữ các ô có trên form. `details` dạng khác (object, thiếu) → mảng rỗng.
 */
export function parseFieldErrors<F extends string>(
  details: unknown,
  fields: readonly F[],
): FieldError<F>[] {
  if (!Array.isArray(details)) return [];
  const result: FieldError<F>[] = [];
  for (const item of details) {
    if (typeof item !== "object" || item === null) continue;
    const { field, message } = item as Record<string, unknown>;
    if (typeof field !== "string" || typeof message !== "string") continue;
    if (!(fields as readonly string[]).includes(field)) continue;
    // Mỗi ô chỉ hiện lỗi đầu tiên
    if (result.some((e) => e.field === field)) continue;
    result.push({ field: field as F, message });
  }
  return result;
}

export function toFormError<F extends string>(
  error: unknown,
  { fields, messages, fieldCodes = {}, detailCodes = FIELD_DETAIL_CODES }: Options<F>,
): FormErrorResult<F> {
  if (isApiError(error)) {
    const field = fieldCodes[error.code];
    const message = messages[error.code];
    if (field && message) return { fieldErrors: [{ field, message }], banner: null };

    // Chỉ các mã trong danh sách cho phép: câu trong details là tiếng Việt, trùng câu của schema
    // form (400) hoặc câu nghiệp vụ của API (422). Không khớp ô nào → thông báo chung.
    if (detailCodes.includes(error.code)) {
      const fieldErrors = parseFieldErrors(error.details, fields);
      if (fieldErrors.length > 0) return { fieldErrors, banner: null };
    }
  }
  return { fieldErrors: [], banner: getErrorMessage(error, messages) };
}

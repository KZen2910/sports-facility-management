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
};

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
  { fields, messages, fieldCodes = {} }: Options<F>,
): FormErrorResult<F> {
  if (isApiError(error)) {
    const field = fieldCodes[error.code];
    const message = messages[error.code];
    if (field && message) return { fieldErrors: [{ field, message }], banner: null };

    // Mọi mã lỗi có `details` theo ô (design pricing 4): câu trong details là tiếng Việt, trùng
    // câu của schema form (400) hoặc câu nghiệp vụ của API (422). Không khớp ô nào → thông báo chung.
    const fieldErrors = parseFieldErrors(error.details, fields);
    if (fieldErrors.length > 0) return { fieldErrors, banner: null };
  }
  return { fieldErrors: [], banner: getErrorMessage(error, messages) };
}

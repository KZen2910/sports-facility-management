import { isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";

// Chuyển lỗi API của form đăng nhập / đăng ký thành lỗi dưới từng ô hoặc thông báo chung.

export const LOGIN_ERROR_MESSAGES: ErrorMessages = {
  INVALID_CREDENTIALS: "Email hoặc mật khẩu không đúng",
  TOO_MANY_REQUESTS: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
};

export const REGISTER_ERROR_MESSAGES: ErrorMessages = {
  EMAIL_TAKEN: "Email này đã được sử dụng",
  TOO_MANY_REQUESTS: "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
};

/** Trang khu vực cần đăng nhập khi không hỏi được API /me (getAreaAccess trạng thái "busy"). */
export const AREA_ERROR_MESSAGES: ErrorMessages = {
  TOO_MANY_REQUESTS: "Hệ thống đang bận, vui lòng thử lại sau ít phút",
};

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

/** Đọc `details` của lỗi 400 (`[{ field, message }]`), chỉ giữ các ô có trên form. */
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

    if (error.code === "BAD_REQUEST") {
      // Câu trong details trùng câu của schema form (BR-13), đều là tiếng Việt.
      const fieldErrors = parseFieldErrors(error.details, fields);
      if (fieldErrors.length > 0) return { fieldErrors, banner: null };
    }
  }
  return { fieldErrors: [], banner: getErrorMessage(error, messages) };
}

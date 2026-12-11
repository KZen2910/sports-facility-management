import { isAuthError } from "@/features/my-bookings/errors";
import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { parseFieldErrors, type FieldError } from "@/lib/form-errors";
import { FORM_FIELDS, type FormField } from "./schema";

// Thông báo của /admin/settings theo error.code (design 2.5, 4.3). Không câu nào chứa mã HTTP.

export const SETTINGS_LOAD_ERROR_TITLE = "Không tải được cấu hình chủ đề";
export const SAVE_FALLBACK_MESSAGE = "Chưa lưu được cấu hình, vui lòng thử lại";
export const CHANGED_CODE = "SEASONAL_THEME_CHANGED";

export const SEASON_ERROR_MESSAGES: ErrorMessages = {
  SEASONAL_THEME_CHANGED: "Cấu hình vừa được người khác thay đổi, vui lòng tải lại",
  SEASONAL_THEME_NOT_FOUND: "Chủ đề không còn được hỗ trợ, vui lòng tải lại",
  DEMO_ACCOUNT_READONLY: "Tài khoản demo không được thực hiện thao tác này",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhiều lần, vui lòng thử lại sau",
};

export const loadErrorMessage = (error: unknown): string =>
  getErrorMessage(error, SEASON_ERROR_MESSAGES);

export type SaveOutcome =
  | { kind: "login" }
  /** Dữ liệu cũ: hiện thông báo kèm nút "Tải lại". */
  | { kind: "reload"; message: string }
  /** Quản lý demo: toast lỗi, giữ nguyên form. */
  | { kind: "toast"; message: string }
  | { kind: "form"; fieldErrors: FieldError<FormField>[]; banner: string | null };

/** Chuyển lỗi của PUT thành một hành động trên giao diện. */
export function saveOutcome(error: unknown): SaveOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "form", fieldErrors: [], banner: SAVE_FALLBACK_MESSAGE };
  const message = getErrorMessage(error, SEASON_ERROR_MESSAGES);
  if (error.code === CHANGED_CODE || error.code === "SEASONAL_THEME_NOT_FOUND") {
    return { kind: "reload", message };
  }
  if (error.code === "DEMO_ACCOUNT_READONLY") return { kind: "toast", message };
  if (error.code === "BAD_REQUEST") {
    // `field` có thể là "start.month": lấy đoạn đầu
    const details = Array.isArray(error.details)
      ? error.details.map((d: unknown) => {
          const item = d as { field?: unknown; message?: unknown };
          return {
            field: typeof item.field === "string" ? item.field.split(".")[0] : item.field,
            message: item.message,
          };
        })
      : error.details;
    const fieldErrors = parseFieldErrors(details, FORM_FIELDS);
    if (fieldErrors.length > 0) return { kind: "form", fieldErrors, banner: null };
  }
  return { kind: "form", fieldErrors: [], banner: message };
}

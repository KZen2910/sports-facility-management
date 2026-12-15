import { isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { EXPENSE_MESSAGES } from "@/lib/validation/expenses";

// Câu lỗi trang Chi phí theo error.code (design 2.11, AC-05.5, AC-05.6). Không hiện mã HTTP.

export const EXPENSE_LOAD_ERROR = "Không tải được danh sách chi phí";
export const EXPENSE_SAVE_ERROR = "Không lưu được chi phí, vui lòng thử lại";
export const EXPENSE_DELETE_ERROR = "Không xoá được chi phí, vui lòng thử lại";
export const EXPENSE_MARK_ERROR =
  "Không cập nhật được trạng thái chi phí của tháng, vui lòng thử lại";
export const VENUE_LIST_ERROR = "Không tải được danh sách cụm sân";

export const EXPENSE_ERROR_MESSAGES: ErrorMessages = {
  FORBIDDEN: "Bạn không có quyền xem trang này",
  DEMO_ACCOUNT_READONLY: EXPENSE_MESSAGES.demo,
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  EXPENSE_NOT_FOUND: "Khoản chi phí không còn tồn tại",
  EXPENSE_CHANGED: "Khoản chi phí vừa được người khác sửa, vui lòng tải lại",
  EXPENSE_MONTH_HAS_ITEMS: "Cụm sân này đã có khoản chi phí trong tháng",
};

/** Câu cho người dùng; mạng / 5xx / mã lạ → câu chung của thao tác (`fallback`). */
export function expenseErrorMessage(error: unknown, fallback = EXPENSE_SAVE_ERROR): string {
  if (!isApiError(error)) return fallback;
  const specific = EXPENSE_ERROR_MESSAGES[error.code];
  if (specific) return specific;
  const common = getErrorMessage(error);
  return error.code === "NETWORK_ERROR" ||
    error.code === "INTERNAL_ERROR" ||
    error.code === "INVALID_RESPONSE"
    ? fallback
    : common;
}

/** Lỗi mà danh sách phải tải lại (khoản đã đổi / mất): nơi gọi đã invalidate trong mutation. */
export const isStaleExpenseError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "EXPENSE_CHANGED" || error.code === "EXPENSE_NOT_FOUND");

export const isDemoReadonly = (error: unknown): boolean =>
  isApiError(error) && error.code === "DEMO_ACCOUNT_READONLY";

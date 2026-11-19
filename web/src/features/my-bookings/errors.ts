import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import type { ErrorMessages } from "@/lib/error-messages";

// Kết quả huỷ đơn theo error.code (design my-account 4.1, bảng 4.3). Không câu nào chứa mã HTTP hay
// tên mã. Mỗi mã một hành động: chuyển /login, đóng hộp + toast + tải lại, hoặc giữ hộp mở báo lỗi.

export const CANCEL_FALLBACK_MESSAGE = "Không huỷ được đơn, vui lòng thử lại";
export const FORBIDDEN_MESSAGE = "Chỉ tài khoản khách hàng có đơn đặt sân";

/** Đơn đã đổi trạng thái / không còn: đóng hộp, báo, tải lại danh sách. */
const STALE_MESSAGES: Readonly<Record<string, string>> = {
  CANCEL_DEADLINE_PASSED: "Chỉ huỷ được trước giờ chơi 24 giờ",
  BOOKING_ALREADY_CANCELLED: "Đơn này đã được huỷ trước đó",
  BOOKING_NOT_CANCELLABLE: "Đơn này không thể huỷ",
  NOT_FOUND: "Không tìm thấy đơn",
};

export type CancelOutcome =
  /** Phiên hết: chuyển /login?next=<trang đang mở>. */
  | { kind: "login" }
  /** Đóng hộp, toast lỗi; `refetch` → tải lại danh sách (nút biến mất / đơn đổi trạng thái). */
  | { kind: "toast"; message: string; refetch: boolean }
  /** Lỗi tạm thời (mạng, 5xx, 429): giữ hộp mở, câu lỗi trong hộp, thẻ giữ trạng thái cũ. */
  | { kind: "inline"; message: string };

export const isAuthError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

export function cancelErrorOutcome(error: unknown): CancelOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: CANCEL_FALLBACK_MESSAGE };
  const stale = STALE_MESSAGES[error.code];
  if (stale) return { kind: "toast", message: stale, refetch: true };
  if (error.code === "FORBIDDEN") {
    return { kind: "toast", message: FORBIDDEN_MESSAGE, refetch: false };
  }
  if (error.code === TOO_MANY_REQUESTS) {
    return { kind: "inline", message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" };
  }
  return { kind: "inline", message: CANCEL_FALLBACK_MESSAGE };
}

// --- Huỷ cả chuỗi (design recurring-booking 4.4, 4.5) --------------------------------------------

export const SERIES_CANCEL_FALLBACK_MESSAGE = "Không huỷ được chuỗi, vui lòng thử lại";
export const SERIES_LOAD_ERROR_MESSAGE = "Không tải được thông tin chuỗi";

const SERIES_STALE_MESSAGES: Readonly<Record<string, string>> = {
  NOTHING_TO_CANCEL: "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)",
  NOT_FOUND: "Không tìm thấy chuỗi định kỳ",
};

/** Mạng / 5xx / 429: giữ hộp mở, không buổi nào đổi (TC-132). */
export function seriesCancelOutcome(error: unknown): CancelOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: SERIES_CANCEL_FALLBACK_MESSAGE };
  const stale = SERIES_STALE_MESSAGES[error.code];
  if (stale) return { kind: "toast", message: stale, refetch: true };
  if (error.code === "FORBIDDEN") {
    return { kind: "toast", message: FORBIDDEN_MESSAGE, refetch: false };
  }
  return { kind: "inline", message: SERIES_CANCEL_FALLBACK_MESSAGE };
}

/** Câu khi không tải được danh sách đơn (nút "Thử lại" đi kèm). */
export const LIST_ERROR_MESSAGES: ErrorMessages = {
  FORBIDDEN: FORBIDDEN_MESSAGE,
};

import { isAuthError } from "@/features/my-bookings/errors";
import { isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { parseFieldErrors } from "@/lib/form-errors";

// Thông báo của /admin/bookings, /admin/calendar theo error.code (design admin-bookings 4.4). Không
// câu nào chứa mã HTTP hay tên mã. Lỗi đọc → câu dưới tiêu đề "Không tải được …" (kèm "Thử lại");
// lỗi huỷ → hành động: chuyển /login, refresh (403), giữ hộp mở báo lỗi, hoặc đóng hộp + toast +
// tải lại.

export const LIST_LOAD_ERROR_TITLE = "Không tải được danh sách đơn";
export const DETAIL_LOAD_ERROR_TITLE = "Không tải được chi tiết đơn";
export const CALENDAR_LOAD_ERROR_TITLE = "Không tải được lịch";
export const CANCEL_FALLBACK_MESSAGE = "Không huỷ được đơn, vui lòng thử lại";
export const FORBIDDEN_MESSAGE = "Bạn không có quyền xem trang này";
export const BOOKING_NOT_FOUND_MESSAGE = "Không tìm thấy đơn";
export const SERIES_NOT_FOUND_MESSAGE = "Không tìm thấy chuỗi định kỳ";
export const VENUE_NOT_FOUND_MESSAGE = "Không tìm thấy cụm sân";

/** Câu của lỗi khi đọc dữ liệu (danh sách, chi tiết, lịch). */
const READ_MESSAGES: ErrorMessages = {
  FORBIDDEN: FORBIDDEN_MESSAGE,
  NOT_FOUND: BOOKING_NOT_FOUND_MESSAGE,
  VENUE_NOT_FOUND: VENUE_NOT_FOUND_MESSAGE,
};

/**
 * Câu cho lỗi khi đọc. BAD_REQUEST → câu theo trường đầu tiên trong `details` (câu tiếng Việt của
 * schema API); mạng / 5xx / 503 / 429 / mã lạ → câu chung của lib/error-messages.
 */
export function readErrorMessage(error: unknown): string {
  if (isApiError(error) && error.code === "BAD_REQUEST") {
    const [first] = parseFieldErrors(error.details, [
      "from",
      "to",
      "venueId",
      "courtId",
      "status",
      "q",
      "id",
      "recurringId",
      "sort",
      "page",
      "week",
    ]);
    if (first) return first.message;
  }
  return getErrorMessage(error, READ_MESSAGES);
}

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

export const isNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "NOT_FOUND";

export const isVenueNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "VENUE_NOT_FOUND";

/** Mã lỗi huỷ mà đơn / chuỗi đã đổi trạng thái: tải lại chi tiết, danh sách, lịch. */
export const STALE_CANCEL_CODES: readonly string[] = [
  "NOT_FOUND",
  "BOOKING_ALREADY_CANCELLED",
  "BOOKING_NOT_CANCELLABLE",
  "NOTHING_TO_CANCEL",
];

export const isStaleCancelError = (error: unknown): boolean =>
  isApiError(error) && STALE_CANCEL_CODES.includes(error.code);

export type CancelTarget = "booking" | "series";

export type CancelOutcome =
  /** Phiên hết: chuyển /login?next=<URL hiện tại kèm bộ lọc và bookingId>. */
  | { kind: "login" }
  /** Vai trò vừa đổi: router.refresh() để AreaGate hiện "Không có quyền". */
  | { kind: "forbidden" }
  /** Lý do sai (400 details.reason): lỗi dưới ô lý do, hộp mở. */
  | { kind: "field"; message: string }
  /** Lỗi tạm thời (mạng, 5xx, 503, 429, mã lạ): hộp mở, giữ nội dung ô lý do. */
  | { kind: "inline"; message: string }
  /** Đơn / chuỗi đã đổi: đóng hộp, toast, chi tiết + danh sách + lịch tải lại. */
  | { kind: "toast"; message: string };

const STALE_MESSAGES: Readonly<Record<string, string>> = {
  BOOKING_NOT_CANCELLABLE: "Đơn này không thể huỷ",
  BOOKING_ALREADY_CANCELLED: "Đơn này đã được huỷ trước đó",
  NOTHING_TO_CANCEL: "Chuỗi không còn buổi nào huỷ được",
};

export function cancelErrorOutcome(error: unknown, target: CancelTarget): CancelOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: CANCEL_FALLBACK_MESSAGE };
  if (error.code === "FORBIDDEN") return { kind: "forbidden" };
  if (error.code === "NOT_FOUND") {
    return {
      kind: "toast",
      message: target === "series" ? SERIES_NOT_FOUND_MESSAGE : BOOKING_NOT_FOUND_MESSAGE,
    };
  }
  const stale = STALE_MESSAGES[error.code];
  if (stale) return { kind: "toast", message: stale };
  if (error.code === "BAD_REQUEST") {
    const [reason] = parseFieldErrors(error.details, ["reason"]);
    if (reason) return { kind: "field", message: reason.message };
  }
  return { kind: "inline", message: CANCEL_FALLBACK_MESSAGE };
}

import { isAuthError } from "@/features/my-bookings/errors";
import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import type { ErrorMessages } from "@/lib/error-messages";

// Thông báo của HOÀN TÁC huỷ / check-in theo error.code (design ux-power 2.2). Không câu nào chứa mã
// HTTP hay tên mã. Lỗi của chính thao tác huỷ / check-in giữ ở errors.ts của từng chức năng.

export const UNDO_NOT_AVAILABLE_MESSAGE = "Không thể hoàn tác thao tác này nữa";
export const UNDO_CONFLICT_MESSAGE = "Không hoàn tác được: khung giờ này vừa có người đặt";
export const UNDO_FALLBACK_MESSAGE = "Không hoàn tác được, vui lòng thử lại";

const UNDO_MESSAGES: ErrorMessages = {
  UNDO_NOT_AVAILABLE: UNDO_NOT_AVAILABLE_MESSAGE,
  BOOKING_CONFLICT: UNDO_CONFLICT_MESSAGE,
  BOOKING_LIMIT_REACHED: "Bạn đã có 10 đơn sắp tới, không thể hoàn tác",
  RECURRING_LIMIT_REACHED: "Bạn đã có 3 lịch định kỳ đang hoạt động, không thể hoàn tác",
  RECURRING_VENUE_LIMIT_REACHED:
    "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, không thể hoàn tác",
  NOT_FOUND: "Không tìm thấy đơn",
  DEMO_ACCOUNT_READONLY: "Tài khoản demo không được hoàn tác thao tác này",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  // 503, mạng, 5xx, mã lạ: một câu chung (không lộ mã HTTP)
  SERVER_BUSY: UNDO_FALLBACK_MESSAGE,
  INTERNAL_ERROR: UNDO_FALLBACK_MESSAGE,
  NETWORK_ERROR: UNDO_FALLBACK_MESSAGE,
  INVALID_RESPONSE: UNDO_FALLBACK_MESSAGE,
  BAD_REQUEST: UNDO_FALLBACK_MESSAGE,
};

/** Câu cho lỗi của hoàn tác huỷ / check-in. */
export function undoErrorMessage(error: unknown): string {
  if (!isApiError(error)) return UNDO_FALLBACK_MESSAGE;
  return UNDO_MESSAGES[error.code] ?? UNDO_FALLBACK_MESSAGE;
}

/** Mã lỗi cho biết đơn đã khác so với màn hình: tải lại dữ liệu (đơn giữ trạng thái sau thao tác). */
const STALE_UNDO_CODES: readonly string[] = [
  "UNDO_NOT_AVAILABLE",
  "BOOKING_CONFLICT",
  "BOOKING_LIMIT_REACHED",
  "RECURRING_LIMIT_REACHED",
  "RECURRING_VENUE_LIMIT_REACHED",
  "NOT_FOUND",
];

export const isStaleUndoError = (error: unknown): boolean =>
  isApiError(error) && STALE_UNDO_CODES.includes(error.code);

export { isAuthError };

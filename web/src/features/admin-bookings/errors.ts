import { MOVE_WINDOW_DAYS } from "./move";
import { isAuthError } from "@/features/my-bookings/errors";
import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { formatVnd } from "@/lib/format";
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
/** 403 của tài khoản Quản lý demo huỷ đơn khách thật (TB-1, design 2.11). */
export const DEMO_ACCOUNT_READONLY = "DEMO_ACCOUNT_READONLY";
export const DEMO_CANCEL_MESSAGE = "Tài khoản demo không được huỷ đơn này";
/** 429 của giới hạn huỷ hộ 30 lần / 15 phút / tài khoản (TB-1, design 2.11). */
export const CANCEL_RATE_LIMIT_MESSAGE = "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút";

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
  /**
   * Hộp mở, giữ nội dung ô lý do: lỗi tạm thời (mạng, 5xx, 503, mã lạ), 429 huỷ quá nhiều lần,
   * 403 DEMO_ACCOUNT_READONLY (không refresh – vai trò không đổi, chỉ đơn này bị chặn).
   */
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
  if (error.code === DEMO_ACCOUNT_READONLY) return { kind: "inline", message: DEMO_CANCEL_MESSAGE };
  if (error.code === TOO_MANY_REQUESTS) {
    return { kind: "inline", message: CANCEL_RATE_LIMIT_MESSAGE };
  }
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

// --- Dời đơn, hoàn tác (design admin-calendar-dnd 2.2, requirements "Thông báo theo mã lỗi") -----

export const MOVE_FALLBACK_MESSAGE = "Không dời được đơn, vui lòng thử lại";
export const UNDO_CONFLICT_MESSAGE = "Không hoàn tác được: khung giờ cũ vừa có người đặt";
export const MOVE_CONFLICT_MESSAGE = "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác";
export const MOVE_NO_PRICE_MESSAGE = "Sân chưa có giá cho khung giờ này";
export const MOVE_RATE_LIMIT_MESSAGE = "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút";
export const DEMO_MOVE_MESSAGE = "Tài khoản demo không được dời đơn này";

const MOVE_MESSAGES: ErrorMessages = {
  BOOKING_CONFLICT: MOVE_CONFLICT_MESSAGE,
  BOOKING_CHANGED: "Đơn vừa được thay đổi, lịch đã được tải lại",
  BOOKING_NOT_MOVABLE: "Đơn này không thể dời",
  NO_CHANGE: "Đơn đã ở đúng sân và giờ này",
  COURT_NOT_IN_VENUE: "Chỉ dời được sang sân trong cùng cụm",
  SPORT_MISMATCH: "Chỉ dời được sang sân cùng môn",
  COURT_UNAVAILABLE: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
  PAST_TIME: "Không thể dời sang khung giờ đã qua",
  OUT_OF_MOVE_WINDOW: `Chỉ dời được tới tối đa ${MOVE_WINDOW_DAYS} ngày từ hôm nay`,
  NO_PRICE_RULE: MOVE_NO_PRICE_MESSAGE,
  UNDO_NOT_AVAILABLE: "Không thể hoàn tác thao tác này nữa",
  NOT_FOUND: BOOKING_NOT_FOUND_MESSAGE,
  DEMO_ACCOUNT_READONLY: DEMO_MOVE_MESSAGE,
  [TOO_MANY_REQUESTS]: MOVE_RATE_LIMIT_MESSAGE,
  // Mạng, 500, 503, mã lạ: một câu chung (không lộ mã HTTP)
  SERVER_BUSY: MOVE_FALLBACK_MESSAGE,
  INTERNAL_ERROR: MOVE_FALLBACK_MESSAGE,
  NETWORK_ERROR: MOVE_FALLBACK_MESSAGE,
  INVALID_RESPONSE: MOVE_FALLBACK_MESSAGE,
  BAD_REQUEST: MOVE_FALLBACK_MESSAGE,
};

/** Câu theo mã lỗi khi web tự phát hiện (không qua API): BOOKING_CONFLICT, NO_PRICE_RULE, PAST_TIME... */
export const moveMessageForCode = (code: string): string =>
  MOVE_MESSAGES[code] ?? MOVE_FALLBACK_MESSAGE;

/** Giá mới trong `details.totalPrice` của 409 PRICE_CHANGED; sai dạng → null. */
export function priceChangedTotal(error: unknown): string | null {
  if (!isApiError(error) || error.code !== "PRICE_CHANGED") return null;
  const details = error.details;
  if (typeof details !== "object" || details === null || !("totalPrice" in details)) return null;
  const { totalPrice } = details;
  return typeof totalPrice === "string" && /^\d+$/.test(totalPrice) ? totalPrice : null;
}

/**
 * Câu cho lỗi của dời đơn (`mode: "move"`) hoặc hoàn tác (`"undo"`; chỉ BOOKING_CONFLICT khác câu).
 * Không câu nào chứa mã HTTP hay tên mã.
 */
export function moveErrorMessage(error: unknown, mode: "move" | "undo" = "move"): string {
  if (!isApiError(error)) return MOVE_FALLBACK_MESSAGE;
  if (error.code === "BOOKING_CONFLICT" && mode === "undo") return UNDO_CONFLICT_MESSAGE;
  if (error.code === "PRICE_CHANGED") {
    const total = priceChangedTotal(error);
    return total === null
      ? "Giá đã thay đổi, vui lòng xác nhận lại"
      : `Giá đã thay đổi thành ${formatVnd(total)}, vui lòng xác nhận lại`;
  }
  // Câu có giờ mở cửa thật của cụm do API ghép
  if (error.code === "OUTSIDE_OPENING_HOURS") {
    return error.message.trim() !== ""
      ? error.message
      : "Khung giờ này nằm ngoài giờ mở cửa của sân";
  }
  const own = MOVE_MESSAGES[error.code];
  if (own) return own;
  if (["UNAUTHORIZED", "SESSION_EXPIRED", "FORBIDDEN"].includes(error.code)) {
    return getErrorMessage(error);
  }
  return MOVE_FALLBACK_MESSAGE;
}

/** Mã lỗi cho biết đơn / lịch đã khác so với màn hình: tải lại lịch, chi tiết, danh sách. */
const STALE_MOVE_CODES: readonly string[] = [
  "BOOKING_CHANGED",
  "BOOKING_CONFLICT",
  "BOOKING_NOT_MOVABLE",
  "NOT_FOUND",
  "UNDO_NOT_AVAILABLE",
];

export const isStaleMoveError = (error: unknown): boolean =>
  isApiError(error) && STALE_MOVE_CODES.includes(error.code);

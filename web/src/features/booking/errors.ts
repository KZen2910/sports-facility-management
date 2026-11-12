import { INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { formatVnd } from "@/lib/format";
import type { Booking, BreakdownItem } from "./types";

// Câu tiếng Việt theo error.code của đặt sân (design booking 2.3, BR-13). Không hiện mã HTTP hay
// tên mã cho người dùng. Dùng chung cho lỗi báo giá (price-summary) và lỗi xác nhận (booking-alert).

/** Câu mặc định: lỗi máy chủ, mạng, mã lạ. */
export const BOOKING_FALLBACK_MESSAGE = "Không đặt được sân, vui lòng thử lại";
export const NOT_FOUND_MESSAGE = "Không tìm thấy sân để đặt";
export const QUOTE_RETRY_MESSAGE = "Không lấy được giá, vui lòng thử lại";

export const BOOKING_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  BAD_REQUEST: BOOKING_FALLBACK_MESSAGE,
  FORBIDDEN: "Chỉ tài khoản khách hàng được đặt sân",
  // [Q-QA-06] báo giá trả NOT_FOUND, booking-context trả COURT_NOT_FOUND: cùng một câu
  NOT_FOUND: NOT_FOUND_MESSAGE,
  COURT_NOT_FOUND: NOT_FOUND_MESSAGE,
  BOOKING_CONFLICT: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
  ALREADY_BOOKED: "Bạn đã đặt khung giờ này rồi",
  INVALID_DURATION: "Mỗi lần đặt từ 1 đến 4 giờ",
  PAST_TIME: "Không thể đặt khung giờ đã qua",
  OUT_OF_BOOKING_WINDOW: "Chỉ đặt được từ hôm nay đến 13 ngày tới",
  COURT_UNAVAILABLE: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
  NO_PRICE_RULE: "Sân chưa có giá cho khung giờ này",
  BOOKING_LIMIT_REACHED: "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại sau ít giây",
};

/** 401: không hiện câu, trang chuyển sang /login?next=… */
export const isAuthError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

export const errorCode = (error: unknown): string | null => (isApiError(error) ? error.code : null);

type PriceChangedDetails = { totalPrice: string; breakdown: BreakdownItem[] };

/** `details` của 409 PRICE_CHANGED (dữ liệu công khai). Sai dạng → null. */
export function priceChangedDetails(error: unknown): PriceChangedDetails | null {
  if (!isApiError(error) || error.code !== "PRICE_CHANGED") return null;
  const details = error.details;
  if (typeof details !== "object" || details === null) return null;
  const { totalPrice, breakdown } = details as Record<string, unknown>;
  if (typeof totalPrice !== "string" || !/^\d+$/.test(totalPrice)) return null;
  return { totalPrice, breakdown: Array.isArray(breakdown) ? (breakdown as BreakdownItem[]) : [] };
}

/** Đơn của chính khách trong `details.booking` của 409 ALREADY_BOOKED. Sai dạng → null. */
export function alreadyBookedBooking(error: unknown): Booking | null {
  if (!isApiError(error) || error.code !== "ALREADY_BOOKED") return null;
  const details = error.details;
  if (typeof details !== "object" || details === null || !("booking" in details)) return null;
  const booking = (details as { booking: unknown }).booking;
  if (typeof booking !== "object" || booking === null) return null;
  const b = booking as Record<string, unknown>;
  if (
    typeof b.id !== "number" ||
    typeof b.startAt !== "string" ||
    typeof b.endAt !== "string" ||
    typeof b.totalPrice !== "string" ||
    typeof b.court !== "object" ||
    b.court === null ||
    typeof b.venue !== "object" ||
    b.venue === null
  ) {
    return null;
  }
  return booking as Booking;
}

/** Câu hiển thị cho một lỗi của đặt sân / báo giá (TC-120). 401 trả "" (nơi gọi chuyển trang). */
export function bookingErrorMessage(error: unknown): string {
  if (!isApiError(error)) return BOOKING_FALLBACK_MESSAGE;
  if (isAuthError(error)) return "";
  if (error.code === "PRICE_CHANGED") {
    const details = priceChangedDetails(error);
    // [Q-QA-10] web tự ghép câu có giá mới, không dùng message của API
    return details
      ? `Giá sân vừa thay đổi, tổng mới là ${formatVnd(details.totalPrice)}. Vui lòng xác nhận lại`
      : "Giá sân vừa thay đổi, vui lòng xác nhận lại";
  }
  // Câu có giờ mở cửa thật của cụm do API ghép
  if (error.code === "OUTSIDE_OPENING_HOURS") {
    return error.message.trim() !== ""
      ? error.message
      : "Khung giờ này nằm ngoài giờ mở cửa của sân";
  }
  return BOOKING_ERROR_MESSAGES[error.code] ?? BOOKING_FALLBACK_MESSAGE;
}

const RETRYABLE_CODES = new Set([
  NETWORK_ERROR,
  INVALID_RESPONSE,
  "INTERNAL_ERROR",
  TOO_MANY_REQUESTS,
  "SERVER_BUSY",
]);

/**
 * Lỗi tạm thời (mạng, 5xx, 429): gửi lại có thể thành công → có nút "Thử lại" [Q-QA-08].
 * Lỗi nghiệp vụ (NO_PRICE_RULE, PAST_TIME, …) gửi lại vẫn vậy → không có "Thử lại".
 */
export function isRetryableError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  if (RETRYABLE_CODES.has(error.code)) return true;
  return error.status === 0 || error.status >= 500;
}

/** Kiểu khối báo lỗi (Figma dat-san/loi): vàng cho đổi giá, xám cho "đã đặt rồi", còn lại đỏ. */
export type AlertTone = "destructive" | "warning" | "neutral";

export const alertTone = (error: unknown): AlertTone => {
  const code = errorCode(error);
  if (code === "PRICE_CHANGED") return "warning";
  if (code === "ALREADY_BOOKED") return "neutral";
  return "destructive";
};

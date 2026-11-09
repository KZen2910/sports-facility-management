import { isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";

// Câu tiếng Việt theo error.code của API bảng giá (design 2.10). Không hiện `message` của API.

/** Câu khi tải dữ liệu của trang lỗi (AC-01.5). */
export const LOAD_ERROR = "Không tải được bảng giá";
export const LOAD_TARGETS_ERROR = "Không tải được danh sách sân con";

export const PRICE_SOURCE_EMPTY_MESSAGES = {
  /** Sao chép sang ngày khác (copy-days). */
  day: "Ngày này chưa có khung giá để sao chép",
  /** Sao chép sang sân khác (copy-courts). */
  court: "Sân con chưa có bảng giá để sao chép",
} as const;

export const PRICING_ERROR_MESSAGES: ErrorMessages = {
  COURT_NOT_FOUND: "Không tìm thấy sân con",
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  // Câu chi tiết từng khung nằm trong `details`; câu này chỉ dùng khi không đọc được details.
  PRICE_OUTSIDE_OPENING_HOURS: "Có khung giờ nằm ngoài giờ mở cửa của cụm sân",
  INVALID_TARGET_COURT: "Danh sách sân con không hợp lệ, vui lòng tải lại",
  SPORT_MISMATCH: "Chỉ sao chép được sang sân con cùng môn",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
  // API dùng một mã PRICE_SOURCE_EMPTY; hai khoá dưới để chọn câu theo dialog (Q-QA-02)
  PRICE_SOURCE_EMPTY_DAY: PRICE_SOURCE_EMPTY_MESSAGES.day,
  PRICE_SOURCE_EMPTY_COURT: PRICE_SOURCE_EMPTY_MESSAGES.court,
};

/** Lỗi đặt sân liên quan tới bảng giá (bước 5 dùng cùng bảng lỗi đặt sân). */
export const BOOKING_PRICE_ERROR_MESSAGES: ErrorMessages = {
  NO_PRICE_RULE: "Sân chưa có giá cho khung giờ này",
};

/** Dialog / thao tác đang gọi API (để chọn câu cho PRICE_SOURCE_EMPTY). */
export type PricingErrorContext = "day-editor" | "copy-days" | "copy-courts" | "load";

/**
 * Câu cho người dùng theo error.code và dialog đang mở. PRICE_SOURCE_EMPTY: copy-days → "Ngày này
 * chưa có khung giá để sao chép", copy-courts → "Sân con chưa có bảng giá để sao chép" (Q-QA-02).
 */
export function pricingErrorMessage(error: unknown, context: PricingErrorContext): string {
  if (isApiError(error) && error.code === "PRICE_SOURCE_EMPTY") {
    return context === "copy-courts"
      ? PRICE_SOURCE_EMPTY_MESSAGES.court
      : PRICE_SOURCE_EMPTY_MESSAGES.day;
  }
  return getErrorMessage(error, PRICING_ERROR_MESSAGES);
}

/**
 * Các câu trong `details` (422 PRICE_OUTSIDE_OPENING_HOURS của sao chép: mỗi sân đích / khung một
 * câu, AC-04.3). Chỉ trả khi mọi phần tử đúng dạng `{ field, message }`; ngược lại [].
 */
export function detailMessages(error: unknown): string[] {
  if (!isApiError(error) || !Array.isArray(error.details)) return [];
  const messages: string[] = [];
  for (const item of error.details) {
    if (typeof item !== "object" || item === null) return [];
    const { message } = item as Record<string, unknown>;
    if (typeof message !== "string") return [];
    if (!messages.includes(message)) messages.push(message);
  }
  return messages;
}

/**
 * Lỗi cho thấy giờ mở cửa / sân con trên màn hình đã cũ (admin khác vừa thu hẹp giờ cụm hoặc xoá
 * sân). Nơi gọi tải lại bảng giá để mô tả dialog, ô chọn giờ, đầu trang và nhãn "Ngoài giờ mở cửa"
 * theo giờ mới (BUG-01); nội dung đang sửa nằm trong form nên không mất.
 */
export const isStaleDataError = (error: unknown): boolean =>
  isApiError(error) &&
  (error.code === "PRICE_OUTSIDE_OPENING_HOURS" || error.code === "COURT_NOT_FOUND");

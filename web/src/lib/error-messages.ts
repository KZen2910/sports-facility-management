import { INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "./api";

// Câu thông báo tiếng Việt theo error.code (không hiện mã HTTP hay lỗi kỹ thuật cho người dùng).
// Mỗi chức năng truyền thêm bảng riêng, ví dụ { BOOKING_CONFLICT: "Khung giờ này đã có người đặt..." }.
export type ErrorMessages = Partial<Record<string, string>>;

export const DEFAULT_ERROR_MESSAGE = "Đã có lỗi xảy ra, vui lòng thử lại";

const COMMON_MESSAGES: ErrorMessages = {
  [NETWORK_ERROR]: "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại",
  [INVALID_RESPONSE]: "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
  INTERNAL_ERROR: "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
  UNAUTHORIZED: "Bạn cần đăng nhập để tiếp tục",
  SESSION_EXPIRED: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
  NOT_FOUND: "Không tìm thấy dữ liệu",
  // Chủ đề theo mùa (seasonal-themes design 2.5)
  SEASONAL_THEME_CHANGED: "Cấu hình vừa được người khác thay đổi, vui lòng tải lại",
  SEASONAL_THEME_NOT_FOUND: "Chủ đề không còn được hỗ trợ, vui lòng tải lại",
  BAD_REQUEST: "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  PAYLOAD_TOO_LARGE: "Dữ liệu gửi lên quá lớn",
  // 503: hết lượt thử lại deadlock, chờ khoá quá lâu (MySQL 1205) hoặc transaction quá giờ (P2028)
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
};

/** Lấy câu thông báo cho người dùng: bảng riêng của chức năng → bảng chung → câu mặc định. */
export function getErrorMessage(error: unknown, messages: ErrorMessages = {}): string {
  if (!isApiError(error)) return DEFAULT_ERROR_MESSAGE;
  return messages[error.code] ?? COMMON_MESSAGES[error.code] ?? DEFAULT_ERROR_MESSAGE;
}

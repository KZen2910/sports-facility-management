import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";

// Câu thông báo tiếng Việt theo error.code của chat (design live-chat 2.2, bảng mã lỗi). Không hiện mã
// HTTP hay lỗi kỹ thuật. Mã không có trong bảng → bảng chung (lib/error-messages.ts) → câu mặc định.

export const CHAT_ERROR_MESSAGES: ErrorMessages = {
  CHAT_NOT_FOUND: "Không tìm thấy cuộc trò chuyện",
  CHAT_CLOSED: "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới",
  CHAT_VENUE_UNAVAILABLE: "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác",
  CHAT_DAILY_LIMIT: "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau",
  [TOO_MANY_REQUESTS]: "Bạn gửi nhanh quá, vui lòng đợi một chút",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
  SESSION_EXPIRED: "Phiên đăng nhập đã hết, vui lòng đăng nhập lại",
  UNAUTHORIZED: "Phiên đăng nhập đã hết, vui lòng đăng nhập lại",
};

export const chatErrorMessage = (error: unknown): string =>
  getErrorMessage(error, CHAT_ERROR_MESSAGES);

export const errorCodeOf = (error: unknown): string | null =>
  isApiError(error) ? error.code : null;

/** Hết phiên / bị ngừng: không gửi được nữa, mời đăng nhập lại (AC-03.9). */
export const isSessionError = (error: unknown): boolean =>
  isApiError(error) && (error.status === 401 || error.code === "SESSION_EXPIRED");

/**
 * Lỗi mà việc gửi lại KHÔNG giúp được gì: tin bị loại bỏ, nội dung trả về ô nhập (429, cuộc đã kết
 * thúc, hết phiên, không tìm thấy...). Chỉ lỗi mạng và 5xx mới giữ tin ở dạng "Chưa gửi được" + "Thử lại".
 */
export const isRetryable = (error: unknown): boolean =>
  !isApiError(error) || error.status === 0 || error.status >= 500;

/** Lỗi 503 SERVER_BUSY vẫn thử lại được nhưng có câu riêng; còn lại dùng chatErrorMessage. */
export const SESSION_EXPIRED_MESSAGE = CHAT_ERROR_MESSAGES.SESSION_EXPIRED as string;

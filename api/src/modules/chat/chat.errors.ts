import { AppError } from "../../lib/errors";

// Mã lỗi của chat (design live-chat 2.2). "Không tồn tại" và "ngoài phạm vi" dùng CÙNG một lỗi để
// không lộ cuộc chat của người khác (AC-04.4, AC-05.6).
export const chatNotFound = () =>
  new AppError(404, "CHAT_NOT_FOUND", "Không tìm thấy cuộc trò chuyện");

export const chatAlreadyOpen = (conversationId: number) =>
  new AppError(409, "CHAT_ALREADY_OPEN", "Bạn đang có một cuộc trò chuyện chưa kết thúc", {
    conversationId,
  });

export const chatClosed = () =>
  new AppError(409, "CHAT_CLOSED", "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới");

export const chatVenueUnavailable = () =>
  new AppError(
    422,
    "CHAT_VENUE_UNAVAILABLE",
    "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác",
  );

export const chatDailyLimit = () =>
  new AppError(
    429,
    "CHAT_DAILY_LIMIT",
    "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau",
  );

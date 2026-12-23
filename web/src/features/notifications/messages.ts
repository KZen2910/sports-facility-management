import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";

// Câu tiếng Việt theo error.code của /api/notifications (design 2.3); không hiện mã HTTP hay lỗi kỹ thuật.
const BY_CODE: Readonly<Record<string, string>> = {
  NOTIFICATION_NOT_FOUND: "Không tìm thấy thông báo",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau",
};

export const NOTIFICATION_FALLBACK_MESSAGE = "Không cập nhật được, vui lòng thử lại";
export const NOTIFICATION_LOAD_ERROR = "Không tải được thông báo";

/** Câu cho lỗi khi đánh dấu đã đọc: mã đã biết → câu riêng, còn lại (500, mất mạng, mã lạ) → câu mặc định. */
export function notificationErrorMessage(error: unknown): string {
  if (isApiError(error)) return BY_CODE[error.code] ?? NOTIFICATION_FALLBACK_MESSAGE;
  return NOTIFICATION_FALLBACK_MESSAGE;
}

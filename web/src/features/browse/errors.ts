import { isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { isRealDate } from "./dates";

// Câu tiếng Việt theo error.code của API tra cứu công khai (design venue-browse 2.9). Không hiện mã
// HTTP hay tên mã cho người dùng.

/** Tiêu đề khối lỗi từng vùng. */
export const LOAD_ERROR = {
  featured: "Không tải được cụm sân nổi bật",
  venues: "Không tải được danh sách cụm sân",
  availability: "Không tải được lịch sân",
} as const;

export const BROWSE_ERROR_MESSAGES: ErrorMessages = {
  VENUE_NOT_FOUND: "Cụm sân không còn nhận đặt",
  BAD_REQUEST: "Ngày đã chọn không còn hợp lệ, vui lòng chọn lại ngày",
};

export const browseErrorMessage = (error: unknown): string =>
  getErrorMessage(error, BROWSE_ERROR_MESSAGES);

/** Lưới giờ: 404 (cụm vừa ngừng sau khi trang được cache) có tiêu đề riêng, không nút thử lại. */
export function availabilityError(error: unknown): {
  title: string;
  message: string;
  retry: boolean;
} {
  if (isApiError(error) && error.code === "VENUE_NOT_FOUND") {
    return {
      title: "Cụm sân không còn nhận đặt",
      message: "Cụm sân này vừa tạm ngừng nhận đặt. Hãy xem các cụm sân khác.",
      retry: false,
    };
  }
  return { title: LOAD_ERROR.availability, message: browseErrorMessage(error), retry: true };
}

/** API trả 400 cho ngày (thường do trình duyệt và máy chủ lệch ngày lúc qua nửa đêm). */
export const isBadRequest = (error: unknown): boolean =>
  isApiError(error) && error.code === "BAD_REQUEST";

/**
 * "Hôm nay" theo đồng hồ API (yyyy-MM-dd giờ VN) trong `details[].today` của lỗi 400 ngày
 * (design 2.6). Không có / sai định dạng → null (API cũ, lỗi khác).
 */
export function serverTodayFrom(error: unknown): string | null {
  if (!isBadRequest(error) || !isApiError(error) || !Array.isArray(error.details)) return null;
  for (const item of error.details as unknown[]) {
    if (typeof item !== "object" || item === null || !("today" in item)) continue;
    const { today } = item;
    if (typeof today === "string" && isRealDate(today)) return today;
  }
  return null;
}

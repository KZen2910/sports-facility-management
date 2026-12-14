import { INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE, getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { parseFieldErrors } from "@/lib/form-errors";
import { EXPORT_INTERRUPTED } from "./download";

// Câu lỗi khi xuất Excel theo error.code (design excel-export 2.4, BR-12). Không câu nào chứa mã HTTP
// hay chữ kỹ thuật; mạng, 5xx, trang HTML của proxy và mã lạ đều về một câu chung.

export const EXPORT_FALLBACK_MESSAGE = "Không xuất được file, vui lòng thử lại";
export const EXPORT_BAD_REQUEST_MESSAGE = "Bộ lọc chưa hợp lệ, vui lòng kiểm tra lại";

// Chép đúng câu của API (api/.../exports.schema.ts EXPORT_MESSAGES); test parity so lại.
export const EXPORT_TOO_LARGE_MESSAGE =
  "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm";
export const EXPORT_RATE_LIMIT_MESSAGE =
  "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút";
export const EXPORT_IN_PROGRESS_MESSAGE = "Đang tạo một file khác, vui lòng chờ xong";

const MESSAGES: ErrorMessages = {
  FORBIDDEN: "Bạn không có quyền xuất báo cáo",
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  SPORT_NOT_FOUND: "Không tìm thấy môn",
  EXPORT_TOO_LARGE: EXPORT_TOO_LARGE_MESSAGE,
  [TOO_MANY_REQUESTS]: EXPORT_RATE_LIMIT_MESSAGE,
  EXPORT_IN_PROGRESS: EXPORT_IN_PROGRESS_MESSAGE,
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
  [EXPORT_INTERRUPTED]: "Xuất file bị gián đoạn, vui lòng thử lại",
  [NETWORK_ERROR]: EXPORT_FALLBACK_MESSAGE,
  [INVALID_RESPONSE]: EXPORT_FALLBACK_MESSAGE,
  INTERNAL_ERROR: EXPORT_FALLBACK_MESSAGE,
  NOT_FOUND: EXPORT_FALLBACK_MESSAGE,
};

const FIELDS = ["from", "to", "venueId", "courtId", "status", "q", "sort"] as const;

/** Câu hiển thị cho người dùng; BAD_REQUEST lấy câu của ô đầu tiên API báo (câu tiếng Việt của schema). */
export function exportErrorMessage(error: unknown): string {
  if (isApiError(error) && error.code === "BAD_REQUEST") {
    const [first] = parseFieldErrors(error.details, FIELDS);
    return first?.message ?? EXPORT_BAD_REQUEST_MESSAGE;
  }
  const message = getErrorMessage(error, MESSAGES);
  return message === DEFAULT_ERROR_MESSAGE ? EXPORT_FALLBACK_MESSAGE : message;
}

export const isForbiddenExport = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

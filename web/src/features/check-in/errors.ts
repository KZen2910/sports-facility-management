import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { isApiError } from "@/lib/api";

// Thông báo tiếng Việt theo error.code của mã QR check-in (design wave6 1.3, 1.4). Không câu nào chứa
// mã HTTP hay tên mã.

/** Khách xem mã QR của đơn mình (GET /api/me/bookings/:id/check-in-code). */
export const MY_CODE_ERROR_MESSAGES: ErrorMessages = {
  NOT_FOUND: "Không tìm thấy đơn này",
  CHECK_IN_CODE_UNAVAILABLE:
    "Đơn này không còn dùng được mã check-in (đã huỷ, đã nhận sân hoặc đã kết thúc)",
};

/** Nhân viên xác minh mã (POST /api/staff/check-in-codes/verify). */
export const VERIFY_ERROR_MESSAGES: ErrorMessages = {
  INVALID_CHECK_IN_CODE: "Mã không hợp lệ. Hãy quét lại hoặc kiểm tra mã khách đọc.",
  CHECK_IN_CODE_EXPIRED: "Mã đã hết hạn: buổi chơi này đã kết thúc.",
  CHECK_IN_CODE_NOT_TODAY: "Mã này của đơn ngày khác. Chỉ xác minh được vào đúng ngày chơi.",
  CHECK_IN_CODE_UNAVAILABLE: "Đơn này không còn dùng được mã (đã huỷ hoặc đã nhận sân).",
  NOT_FOUND: "Đơn này không thuộc cụm sân bạn được phân công.",
  FORBIDDEN: "Chỉ nhân viên và quản lý mới quét được mã check-in",
};

/** Câu hiển thị cho lỗi lấy mã của khách. */
export const myCodeErrorMessage = (error: unknown): string =>
  getErrorMessage(error, MY_CODE_ERROR_MESSAGES);

/** Câu hiển thị cho lỗi xác minh mã của nhân viên. */
export const verifyErrorMessage = (error: unknown): string =>
  getErrorMessage(error, VERIFY_ERROR_MESSAGES);

const FINAL_CODES = new Set([
  "INVALID_CHECK_IN_CODE",
  "CHECK_IN_CODE_EXPIRED",
  "CHECK_IN_CODE_NOT_TODAY",
  "CHECK_IN_CODE_UNAVAILABLE",
  "NOT_FOUND",
  "BAD_REQUEST",
]);

/**
 * Lỗi mà gửi lại cùng mã cũng vô ích (mã sai, hết hạn, không thuộc cụm, đơn không dùng được): màn quét
 * chỉ cần "Quét mã khác". Lỗi tạm thời (mạng, máy chủ bận, 429) thì thêm "Thử lại".
 */
export const isFinalCodeError = (error: unknown): boolean =>
  isApiError(error) && FINAL_CODES.has(error.code);

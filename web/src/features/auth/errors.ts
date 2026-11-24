import type { ErrorMessages } from "@/lib/error-messages";

// Chuyển lỗi API của form đăng nhập / đăng ký thành lỗi dưới từng ô hoặc thông báo chung.

export const LOGIN_ERROR_MESSAGES: ErrorMessages = {
  INVALID_CREDENTIALS: "Email hoặc mật khẩu không đúng",
  // Đúng mật khẩu nhưng tài khoản bị Quản lý ngừng hoạt động (people BR-08, Q4). Sai mật khẩu vẫn
  // là INVALID_CREDENTIALS – không lộ trạng thái tài khoản.
  ACCOUNT_DISABLED: "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
  TOO_MANY_REQUESTS: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
};

export const REGISTER_ERROR_MESSAGES: ErrorMessages = {
  EMAIL_TAKEN: "Email này đã được sử dụng",
  TOO_MANY_REQUESTS: "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
};

/** Trang khu vực cần đăng nhập khi không hỏi được API /me (getAreaAccess trạng thái "busy"). */
export const AREA_ERROR_MESSAGES: ErrorMessages = {
  TOO_MANY_REQUESTS: "Hệ thống đang bận, vui lòng thử lại sau ít phút",
};

export {
  parseFieldErrors,
  toFormError,
  type FieldError,
  type FormErrorResult,
} from "@/lib/form-errors";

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
  // Phiên đăng nhập (account-tabs 9.2.5)
  SESSION_NOT_FOUND: "Phiên không tồn tại hoặc đã đăng xuất",
  DEMO_ACCOUNT_READONLY: "Tài khoản demo không được thực hiện thao tác này",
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

/** Câu mặc định khi tải ảnh lên lỗi mà không có mã nào khớp (mất mạng, mã lạ). */
export const MEDIA_FALLBACK_MESSAGE = "Không tải được ảnh, vui lòng thử lại";

/**
 * Lỗi tải ảnh cụm sân (media-upload design 2.6, AC-05.4): câu tiếng Việt theo `error.code`, không hiện
 * mã HTTP, tên dịch vụ lưu ảnh hay lỗi kỹ thuật.
 */
export const MEDIA_ERROR_MESSAGES: ErrorMessages = {
  MEDIA_FILE_REQUIRED: "Vui lòng chọn một ảnh",
  MEDIA_FILE_TOO_LARGE: "Ảnh quá lớn (tối đa 5 MB)",
  MEDIA_UNSUPPORTED_TYPE: "Chỉ nhận ảnh JPG, PNG hoặc WebP",
  MEDIA_DIMENSIONS_TOO_LARGE: "Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh)",
  MEDIA_DIMENSIONS_TOO_SMALL: "Ảnh quá nhỏ (tối thiểu 800×500 px)",
  MEDIA_UPLOAD_TIMEOUT: MEDIA_FALLBACK_MESSAGE,
  MEDIA_STORAGE_FAILED: MEDIA_FALLBACK_MESSAGE,
  MEDIA_DISABLED: "Chức năng tải ảnh chưa được bật",
  MEDIA_UPLOAD_IN_PROGRESS: "Đang tải một ảnh khác, vui lòng chờ",
  TOO_MANY_REQUESTS: "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
  DEMO_ACCOUNT_READONLY: "Tài khoản demo không được thực hiện thao tác này",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
  SESSION_EXPIRED: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
  [NETWORK_ERROR]: MEDIA_FALLBACK_MESSAGE,
};

/** Câu lỗi cho một lần tải ảnh; lỗi không biết (kể cả mã lạ) → câu chung của việc tải ảnh. */
export function getMediaErrorMessage(error: unknown): string {
  if (!isApiError(error)) return MEDIA_FALLBACK_MESSAGE;
  return MEDIA_ERROR_MESSAGES[error.code] ?? MEDIA_FALLBACK_MESSAGE;
}

/** Câu theo mã lỗi (chuỗi) cho ô ảnh đã lưu `errorCode` trong state. */
export const mediaErrorMessageFor = (code: string | undefined): string =>
  (code && MEDIA_ERROR_MESSAGES[code]) || MEDIA_FALLBACK_MESSAGE;

// Lỗi tải ảnh có thể khỏi khi gửi lại cùng file: mạng, 5xx, 408 (timeout), 429, hệ thống bận. Lỗi do chính
// file (415, 413, 422, kiểm nhanh phía client) hay do quyền thì gửi lại vẫn lỗi nên không có nút "Thử lại".
const RETRYABLE_MEDIA_CODES: ReadonlySet<string> = new Set([
  NETWORK_ERROR,
  INVALID_RESPONSE,
  TOO_MANY_REQUESTS,
  "INTERNAL_ERROR",
  "SERVER_BUSY",
  "MEDIA_UPLOAD_TIMEOUT",
  "MEDIA_STORAGE_FAILED",
  "MEDIA_UPLOAD_IN_PROGRESS",
]);

export const isRetryableMediaError = (code: string | undefined): boolean =>
  code !== undefined && RETRYABLE_MEDIA_CODES.has(code);

export type ProfileImageKind = "avatar" | "cover";

/** Tối thiểu theo loại ảnh hồ sơ (khớp MEDIA_PROFILES của API). */
const PROFILE_MIN_TEXT: Record<ProfileImageKind, string> = {
  avatar: "256×256",
  cover: "1200×400",
};

/**
 * Câu lỗi tải / gỡ ảnh hồ sơ (account-tabs 2.6): như ảnh cụm sân nhưng câu "ảnh quá nhỏ" theo loại ảnh.
 * Nhận mã lỗi (chuỗi) vì hàng đợi tải ảnh trả mã, không trả đối tượng lỗi.
 */
export function profileMediaErrorMessage(code: string | undefined, kind: ProfileImageKind): string {
  if (code === "MEDIA_DIMENSIONS_TOO_SMALL") {
    return `Ảnh quá nhỏ (tối thiểu ${PROFILE_MIN_TEXT[kind]} px)`;
  }
  return mediaErrorMessageFor(code);
}

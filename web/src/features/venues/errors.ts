import { ApiError, isApiError } from "@/lib/api";
import type { ErrorMessages } from "@/lib/error-messages";
import type { HoursConflictDetails } from "./types";

// Câu tiếng Việt theo error.code của API quản trị cụm sân / sân con / môn (design 2.10).

export const VENUE_ERROR_MESSAGES: ErrorMessages = {
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  SLUG_TAKEN: "Đường dẫn này đã được dùng cho cụm sân khác",
  // 403 khi tài khoản demo gỡ / đổi thứ tự / sửa alt / thêm ảnh tải lên (ảnh mẫu vẫn đổi được)
  DEMO_ACCOUNT_READONLY: "Tài khoản demo chỉ đổi được ảnh mẫu, không sửa được ảnh đã tải lên",
};

export const COURT_ERROR_MESSAGES: ErrorMessages = {
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  COURT_NOT_FOUND: "Không tìm thấy sân con",
  COURT_NAME_TAKEN: "Tên sân con đã có trong cụm sân này",
  COURT_HAS_BOOKINGS: "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới",
  INVALID_SPORT: "Môn không hợp lệ, vui lòng chọn lại",
  SPORT_INACTIVE: "Môn này đang ngừng hoạt động",
};

export const SPORT_ERROR_MESSAGES: ErrorMessages = {
  SPORT_NOT_FOUND: "Không tìm thấy môn",
  SPORT_NAME_TAKEN: "Môn này đã có",
};

/** Mã lỗi nghiệp vụ hiển thị dưới một ô cụ thể của form (dùng với toFormError). */
export const VENUE_FIELD_CODES = { SLUG_TAKEN: "slug" } as const;
export const COURT_FIELD_CODES = {
  COURT_NAME_TAKEN: "name",
  COURT_HAS_BOOKINGS: "sportId",
  INVALID_SPORT: "sportId",
  SPORT_INACTIVE: "sportId",
} as const;
export const SPORT_FIELD_CODES = { SPORT_NAME_TAKEN: "name" } as const;

/** Thông báo trạng thái tải lỗi của từng màn hình. */
export const LOAD_ERROR = {
  venues: "Không tải được danh sách cụm sân",
  venue: "Không tải được thông tin cụm sân",
  sports: "Không tải được danh sách môn",
} as const;

export type HoursConflictError = ApiError & {
  code: "HOURS_CONFLICT_BOOKINGS";
  details: HoursConflictDetails;
};

/** 409 HOURS_CONFLICT_BOOKINGS có `details: { count }` hợp lệ (BR-05, Q-QA-09). */
export function isHoursConflict(error: unknown): error is HoursConflictError {
  if (!isApiError(error) || error.code !== "HOURS_CONFLICT_BOOKINGS") return false;
  const { details } = error;
  return (
    typeof details === "object" &&
    details !== null &&
    "count" in details &&
    typeof details.count === "number" &&
    Number.isInteger(details.count) &&
    details.count > 0
  );
}

/** Câu trong hộp thoại xác nhận khi đổi giờ mở cửa làm N đơn sắp tới nằm ngoài khung mới. */
export const hoursConflictMessage = (count: number): string =>
  `Có ${count} đơn sắp tới nằm ngoài giờ mở cửa mới. Các đơn này vẫn giữ nguyên. Vẫn lưu?`;

/** Phiên hết / chưa đăng nhập khi đang thao tác: chuyển tới trang đăng nhập (TC-223). */
export const isUnauthenticated = (error: unknown): boolean =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

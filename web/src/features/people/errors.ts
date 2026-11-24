import { isAuthError } from "@/features/my-bookings/errors";
import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { parseFieldErrors } from "@/lib/form-errors";

// Thông báo của /admin/staff, /admin/customers theo error.code (people design 4.3). Không câu nào
// chứa mã HTTP hay tên mã. Lỗi đọc → câu dưới tiêu đề "Không tải được …" (kèm "Thử lại"); lỗi ghi →
// một hành động: chuyển /login, refresh (403 – AreaGate hiện "Không có quyền"), giữ hộp mở báo lỗi
// (dữ liệu nhập giữ nguyên), hoặc đóng hộp + toast + tải lại (đối tượng đã đổi / không còn).

export const STAFF_LOAD_ERROR_TITLE = "Không tải được danh sách nhân viên";
export const CUSTOMERS_LOAD_ERROR_TITLE = "Không tải được danh sách khách hàng";
export const CUSTOMER_LOAD_ERROR_TITLE = "Không tải được thông tin khách hàng";
export const VENUES_LOAD_ERROR_TITLE = "Không tải được danh sách cụm sân";
export const ACTION_FALLBACK_MESSAGE = "Chưa lưu được thay đổi, vui lòng thử lại";

export const STAFF_NOT_FOUND_MESSAGE = "Không tìm thấy nhân viên";
export const CUSTOMER_NOT_FOUND_MESSAGE = "Không tìm thấy khách hàng";
export const STATUS_CHANGED_MESSAGE = "Trạng thái tài khoản đã thay đổi, vui lòng tải lại";
export const DEMO_MESSAGE = "Tài khoản demo không được thực hiện thao tác này";

export const PEOPLE_ERROR_MESSAGES: ErrorMessages = {
  EMAIL_TAKEN: "Email này đã được sử dụng",
  STAFF_NOT_FOUND: STAFF_NOT_FOUND_MESSAGE,
  CUSTOMER_NOT_FOUND: CUSTOMER_NOT_FOUND_MESSAGE,
  VENUE_NOT_FOUND: "Không tìm thấy cụm sân",
  VENUE_INACTIVE: "Cụm sân đã ngừng hoạt động, không gán thêm được",
  ACCOUNT_STATUS_CHANGED: STATUS_CHANGED_MESSAGE,
  DEMO_ACCOUNT_READONLY: DEMO_MESSAGE,
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau",
  FORBIDDEN: "Bạn không có quyền xem trang này",
};

/** Câu đầu tiên trong `details` của 400 (câu tiếng Việt của schema API), hoặc null. */
function firstDetail(error: unknown): string | null {
  if (!isApiError(error) || error.code !== "BAD_REQUEST" || !Array.isArray(error.details)) {
    return null;
  }
  const fields = error.details
    .map((d: unknown) =>
      typeof d === "object" && d !== null && "field" in d ? String(d.field) : null,
    )
    .filter((f): f is string => f !== null);
  return parseFieldErrors(error.details, fields)[0]?.message ?? null;
}

/** Câu cho lỗi khi đọc danh sách / chi tiết. */
export function readErrorMessage(error: unknown): string {
  return firstDetail(error) ?? getErrorMessage(error, PEOPLE_ERROR_MESSAGES);
}

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

export const isCustomerNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "CUSTOMER_NOT_FOUND";

/** Mã lỗi ghi mà đối tượng đã đổi / không còn: đóng hộp, toast, tải lại danh sách. */
const STALE_CODES: readonly string[] = [
  "STAFF_NOT_FOUND",
  "CUSTOMER_NOT_FOUND",
  "ACCOUNT_STATUS_CHANGED",
];

export type ActionOutcome =
  /** Phiên hết: chuyển /login?next=<URL hiện tại>. */
  | { kind: "login" }
  /** Vai trò vừa đổi: router.refresh() để AreaGate hiện "Không có quyền". */
  | { kind: "forbidden" }
  /**
   * Hộp mở, giữ dữ liệu đã nhập: dữ liệu sai (400), cụm sai (404 / 422), email trùng, demo (403),
   * 429, lỗi tạm thời (mạng, 5xx, 503), mã lạ.
   */
  | { kind: "inline"; message: string }
  /** Đối tượng đã đổi (404 nhân viên / khách, 409 trạng thái): đóng hộp, toast, tải lại. */
  | { kind: "stale"; message: string };

export function actionErrorOutcome(error: unknown): ActionOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: ACTION_FALLBACK_MESSAGE };
  if (error.code === "FORBIDDEN") return { kind: "forbidden" };
  const message = PEOPLE_ERROR_MESSAGES[error.code];
  if (STALE_CODES.includes(error.code) && message) return { kind: "stale", message };
  const detail = firstDetail(error);
  if (detail) return { kind: "inline", message: detail };
  return { kind: "inline", message: getErrorMessage(error, PEOPLE_ERROR_MESSAGES) };
}

/** /login?next=<trang đang mở kèm bộ lọc và customerId>. */
export const loginHref = (): string => {
  const { pathname, search } = window.location;
  return `/login?next=${encodeURIComponent(`${pathname}${search}`)}`;
};

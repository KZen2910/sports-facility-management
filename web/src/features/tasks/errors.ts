import { isAuthError } from "@/features/my-bookings/errors";
import { INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";
import { parseFieldErrors } from "@/lib/form-errors";

// Thông báo của /admin/tasks và /staff/tasks theo error.code (design tasks 2.14, 4.2, 4.3). Không câu
// nào chứa mã HTTP hay tên mã. Mỗi lỗi ghi → một hành động: chuyển /login, refresh (403 vai trò –
// AreaGate hiện "Không có quyền"), "stale" (đóng sheet / hoàn tác + toast + tải lại bảng), hoặc
// "inline" (giữ sheet mở / hoàn tác thẻ + câu lỗi).

export const BOARD_LOAD_ERROR_TITLE = "Không tải được bảng công việc";
export const BOARD_LOAD_ERROR_HINT = "Kiểm tra kết nối mạng rồi bấm Thử lại.";
export const MY_TASKS_LOAD_ERROR_TITLE = "Không tải được danh sách việc";
export const TASK_LOAD_ERROR_TITLE = "Không tải được công việc";

/** Lỗi mạng / máy chủ khi lưu (AC-04.7). */
export const SAVE_FALLBACK_MESSAGE = "Không lưu được thay đổi, vui lòng thử lại";
export const NOT_FOUND_MESSAGE = "Công việc không còn tồn tại. Bảng đã được tải lại.";
export const CHANGED_MESSAGE = "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.";
export const STAFF_STALE_MESSAGE = "Công việc đã thay đổi hoặc không còn giao cho bạn";
export const DEMO_MESSAGE = "Tài khoản demo không được thực hiện thao tác này";
export const FILTER_REORDER_MESSAGE = "Bỏ lọc để sắp xếp thứ tự trong cột";

export const TASK_ERROR_MESSAGES: ErrorMessages = {
  TASK_NOT_FOUND: NOT_FOUND_MESSAGE,
  TASK_CHANGED: CHANGED_MESSAGE,
  DEMO_ACCOUNT_READONLY: DEMO_MESSAGE,
  TASK_ASSIGNEE_INVALID: "Nhân viên không hợp lệ hoặc không làm ở cụm sân này",
  TASK_ASSIGNEE_REQUIRED: "Chọn người làm trước khi chuyển việc",
  TASK_COURT_NOT_FOUND: "Không tìm thấy sân",
  TASK_COURT_INACTIVE: "Sân đang ngừng hoạt động",
  TASK_BOOKING_NOT_FOUND: "Không tìm thấy đơn đặt sân",
  TASK_BOOKING_CANCELLED: "Đơn đã bị huỷ, không gắn được",
  // Giới hạn 500 việc hoặc giới hạn demo 50 việc (M-2): cùng mã, một câu không gắn số
  TASK_LIMIT_REACHED: "Đã đạt giới hạn số công việc chưa xong",
  TASK_TRANSITION_INVALID: "Không thể chuyển công việc sang trạng thái này",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
};

/** Lỗi tạm thời / không rõ: câu chung "Không lưu được…" thay cho câu kỹ thuật. */
const TRANSIENT_CODES: readonly string[] = [
  NETWORK_ERROR,
  INVALID_RESPONSE,
  "INTERNAL_ERROR",
  "SERVER_BUSY",
];

const STALE_CODES: readonly string[] = ["TASK_NOT_FOUND", "TASK_CHANGED"];

/** Câu đầu tiên trong `details` của 400 (câu tiếng Việt của schema / service API), hoặc null. */
export function firstDetail(error: unknown): string | null {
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

export type TaskErrorOutcome =
  /** Phiên hết: chuyển /login?next=<URL hiện tại>. */
  | { kind: "login" }
  /** Vai trò vừa đổi: router.refresh() để AreaGate hiện "Không có quyền". */
  | { kind: "forbidden" }
  /** Việc đã đổi / không còn (404 / 409): toast + tải lại (sheet đóng). */
  | { kind: "stale"; message: string }
  /** Còn lại: câu lỗi (trong sheet / toast), thẻ về chỗ cũ. */
  | { kind: "inline"; message: string };

/** Câu cho một lỗi ghi của Quản lý (không phải 401 / 403 vai trò / stale). */
export function adminWriteMessage(error: unknown): string {
  if (!isApiError(error) || TRANSIENT_CODES.includes(error.code)) return SAVE_FALLBACK_MESSAGE;
  return firstDetail(error) ?? TASK_ERROR_MESSAGES[error.code] ?? SAVE_FALLBACK_MESSAGE;
}

/** Lỗi ghi của Quản lý (sheet, kéo thả, menu, xoá). */
export function adminWriteOutcome(error: unknown): TaskErrorOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: SAVE_FALLBACK_MESSAGE };
  if (error.code === "FORBIDDEN") return { kind: "forbidden" };
  if (STALE_CODES.includes(error.code)) {
    return { kind: "stale", message: TASK_ERROR_MESSAGES[error.code] ?? CHANGED_MESSAGE };
  }
  return { kind: "inline", message: adminWriteMessage(error) };
}

/**
 * Lỗi bấm nút của Nhân viên (design 4.3): 404 và 409 cùng một câu (TL-5); giới hạn 500 khi Hoàn tác
 * → câu chung (Q-QA-04); còn lại theo bảng 2.14.
 */
export function staffWriteOutcome(error: unknown): TaskErrorOutcome {
  if (isAuthError(error)) return { kind: "login" };
  if (!isApiError(error)) return { kind: "inline", message: SAVE_FALLBACK_MESSAGE };
  if (error.code === "FORBIDDEN") return { kind: "forbidden" };
  if (STALE_CODES.includes(error.code)) return { kind: "stale", message: STAFF_STALE_MESSAGE };
  if (error.code === "TASK_LIMIT_REACHED") {
    return { kind: "inline", message: SAVE_FALLBACK_MESSAGE };
  }
  return { kind: "inline", message: adminWriteMessage(error) };
}

/** Câu cho lỗi khi đọc bảng / danh sách / một việc. */
export function readErrorMessage(error: unknown): string {
  return getErrorMessage(error, TASK_ERROR_MESSAGES);
}

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

export const isTaskNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "TASK_NOT_FOUND";

/** /login?next=<trang đang mở kèm bộ lọc và taskId>. */
export const loginHref = (): string => {
  const { pathname, search } = window.location;
  return `/login?next=${encodeURIComponent(`${pathname}${search}`)}`;
};

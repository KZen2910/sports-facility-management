import { INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import type { ErrorMessages } from "@/lib/error-messages";
import { MAX_COURT_ROWS, MAX_PRICE_ROWS } from "./constants";

// Câu lỗi nhập Excel theo error.code (design excel-import 3.7, BR-11). Không câu nào chứa mã HTTP hay chữ
// kỹ thuật; mạng, 5xx, trang HTML của proxy và mã lạ đều về một câu chung. Chép đúng câu của API
// (api/.../imports.messages.ts IMPORT_MESSAGES); errors.test.ts so lại.

const dotted = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export const IMPORT_MESSAGES = {
  notXlsx: "Chỉ nhận file .xlsx theo mẫu",
  tooLarge: "File quá lớn (tối đa 1 MB)",
  unreadable: "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại",
  templateMismatch: "File không đúng mẫu, vui lòng tải file mẫu mới",
  tooManyRows: `File có quá nhiều dòng (tối đa ${MAX_COURT_ROWS} sân con, ${dotted(MAX_PRICE_ROWS)} khung giá)`,
  empty: "File không có dữ liệu để nhập",
  stale: "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa",
  expired: "Bản xem trước đã hết hạn, vui lòng tải lại file",
  confirmInProgress: "Đang nhập, vui lòng chờ",
  readInProgress: "Đang đọc một file khác, vui lòng chờ",
  tooManyRequests: "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút",
  demoReadonly: "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
  serverBusy: "Máy chủ đang bận, vui lòng thử lại",
  forbidden: "Bạn không có quyền thực hiện thao tác này",
  venueNotFound: "Không tìm thấy cụm sân",
} as const;

/** 410 / 409 đến từ lần "Thử lại" sau lỗi mạng: lần nhập trước có thể đã ghi xong ở server. */
export const IMPORT_UNCERTAIN_MESSAGE =
  "Không chắc lần nhập trước đã thành công hay chưa. Hãy kiểm tra bảng giá và danh sách sân trước khi nhập lại.";
export const IMPORT_FALLBACK_MESSAGE = "Không nhập được, vui lòng thử lại";
export const TEMPLATE_FALLBACK_MESSAGE = "Không tải được file mẫu, vui lòng thử lại";
export const VENUE_LOAD_ERROR = "Không tải được cụm sân";
export const DEMO_ACCOUNT_READONLY = "DEMO_ACCOUNT_READONLY";

const COMMON: ErrorMessages = {
  FORBIDDEN: IMPORT_MESSAGES.forbidden,
  DEMO_ACCOUNT_READONLY: IMPORT_MESSAGES.demoReadonly,
  VENUE_NOT_FOUND: IMPORT_MESSAGES.venueNotFound,
  IMPORT_NOT_XLSX: IMPORT_MESSAGES.notXlsx,
  IMPORT_FILE_TOO_LARGE: IMPORT_MESSAGES.tooLarge,
  IMPORT_UNREADABLE: IMPORT_MESSAGES.unreadable,
  IMPORT_TEMPLATE_MISMATCH: IMPORT_MESSAGES.templateMismatch,
  IMPORT_TOO_MANY_ROWS: IMPORT_MESSAGES.tooManyRows,
  IMPORT_EMPTY: IMPORT_MESSAGES.empty,
  IMPORT_STALE: IMPORT_MESSAGES.stale,
  IMPORT_PREVIEW_EXPIRED: IMPORT_MESSAGES.expired,
  [TOO_MANY_REQUESTS]: IMPORT_MESSAGES.tooManyRequests,
  SERVER_BUSY: IMPORT_MESSAGES.serverBusy,
  [NETWORK_ERROR]: IMPORT_FALLBACK_MESSAGE,
  [INVALID_RESPONSE]: IMPORT_FALLBACK_MESSAGE,
  INTERNAL_ERROR: IMPORT_FALLBACK_MESSAGE,
  BAD_REQUEST: IMPORT_FALLBACK_MESSAGE,
};

export type ImportPhase = "preview" | "confirm";

/** `IMPORT_IN_PROGRESS` có hai nghĩa: đang đọc file khác (xem trước, 429) và đang ghi (xác nhận, 409). */
export function importErrorMessage(error: unknown, phase: ImportPhase): string {
  if (!isApiError(error)) return IMPORT_FALLBACK_MESSAGE;
  if (error.code === "IMPORT_IN_PROGRESS") {
    return phase === "preview" ? IMPORT_MESSAGES.readInProgress : IMPORT_MESSAGES.confirmInProgress;
  }
  return COMMON[error.code] ?? IMPORT_FALLBACK_MESSAGE;
}

/** 409 IMPORT_STALE / 410: bỏ bản xem trước, quay về bước chọn file. */
export const isDiscardError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "IMPORT_STALE" || error.code === "IMPORT_PREVIEW_EXPIRED");

export const isForbiddenImport = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

export const isDemoReadonly = (error: unknown): boolean =>
  isApiError(error) && error.code === DEMO_ACCOUNT_READONLY;

/**
 * Lỗi mà server có thể đã ghi xong trước khi trả lời hỏng (mạng, trả lời lạ, 5xx trừ SERVER_BUSY là
 * từ chối trước khi ghi). Lần "Thử lại" sau đó nhận 410 / 409 thì không biết dữ liệu đã nhập hay chưa.
 */
export function isOutcomeUncertain(error: unknown): boolean {
  if (!isApiError(error)) return true;
  if (error.code === "SERVER_BUSY") return false;
  return error.status >= 500 || error.code === NETWORK_ERROR || error.code === INVALID_RESPONSE;
}

/** Lỗi hạ tầng (503, 500, mạng, trả lời lạ): cho bấm "Thử lại", bản xem trước còn nguyên. */
export function isRetryable(error: unknown): boolean {
  if (!isApiError(error)) return true;
  return error.status >= 500 || error.code === NETWORK_ERROR || error.code === INVALID_RESPONSE;
}

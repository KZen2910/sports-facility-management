import { AppError } from "../../lib/errors";

// Hằng số, câu thông báo và lỗi cấp file của nhập Excel (design excel-import 3.6, 3.7; ADR-0020).
// Web có bản chép giống hệt các hằng số / câu hiển thị (web/src/features/excel-import/constants.ts,
// errors.ts) kèm test parity.

export const MIB = 1024 * 1024;

export const IMPORT_LIMITS = {
  // Body tải lên (express.raw) và kiểm lại trong bộ đọc
  maxFileBytes: MIB,
  // Tổng byte GIẢI NÉN thật của các entry cần đọc (không tin kích thước khai trong header zip)
  maxUnzippedBytes: 20 * MIB,
  maxSheets: 10,
  maxEntries: 200,
  // Số thẻ <c> mỗi sheet (kể cả ô trống): dừng sớm khi vượt
  maxCells: 60_000,
  maxCourtRows: 50,
  maxPriceRows: 2_000,
  maxCellChars: 1_000,
  // Giới hạn một ô của Excel; shared string dài hơn là file lạ
  maxSharedStringChars: 32_767,
  // Số lỗi dòng trả về (BR-05), phần dư báo bằng errorsTruncated
  maxErrors: 500,
  // Phân tích XML theo khúc, nhả vòng lặp sự kiện giữa các khúc
  parseChunkBytes: 256 * 1024,
  // Giải nén từng khúc nhỏ để dừng sớm khi vượt trần
  inflateChunkBytes: 4 * 1024,
  readTimeoutMs: 10_000,
  previewTtlMs: 30 * 60_000,
  maxPreviews: 50,
  userLimit: 20,
  windowMs: 15 * 60_000,
  maxConcurrentReads: 2,
} as const;

// 2000 → "2.000" (không phụ thuộc ICU của máy chạy)
const dotted = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export const SHEET_COURTS = "Sân con";
export const SHEET_PRICES = "Bảng giá";
export const SHEET_GUIDE = "Hướng dẫn";
export type ImportSheetName = typeof SHEET_COURTS | typeof SHEET_PRICES;

// Tiêu đề cột (BR-03). Đọc: so sau NFC + trim, không phân biệt hoa thường
export const COURT_HEADERS = ["Tên sân con", "Môn"] as const;
export const PRICE_HEADERS = ["Sân con", "Thứ", "Bắt đầu", "Kết thúc", "Giá mỗi giờ (₫)"] as const;
// Tên cột trong lỗi dòng (không kèm "(₫)")
export const COURT_COLUMNS = ["Tên sân con", "Môn"] as const;
export const PRICE_COLUMNS = ["Sân con", "Thứ", "Bắt đầu", "Kết thúc", "Giá mỗi giờ"] as const;

// Tên sân của dòng ví dụ trong file mẫu của cụm chưa có sân con (AC-01.4, QA-13)
export const EXAMPLE_COURT_NAME = "Sân ví dụ – xoá dòng này";
export const EXAMPLE_ROW_NOTE = "Dòng ví dụ – xoá trước khi nhập";

export const DAY_LABELS = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
] as const;
// Thứ tự cột "Thứ" trong file mẫu: Thứ 2 .. Thứ 7, Chủ nhật
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const IMPORT_MESSAGES = {
  notXlsx: "Chỉ nhận file .xlsx theo mẫu",
  tooLarge: "File quá lớn (tối đa 1 MB)",
  unreadable: "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại",
  templateMismatch: "File không đúng mẫu, vui lòng tải file mẫu mới",
  tooManyRows: `File có quá nhiều dòng (tối đa ${IMPORT_LIMITS.maxCourtRows} sân con, ${dotted(IMPORT_LIMITS.maxPriceRows)} khung giá)`,
  empty: "File không có dữ liệu để nhập",
  stale: "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa",
  expired: "Bản xem trước đã hết hạn, vui lòng tải lại file",
  confirmInProgress: "Đang nhập, vui lòng chờ",
  readInProgress: "Đang đọc một file khác, vui lòng chờ",
  tooManyRequests: "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút",
  demoReadonly: "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
  previewIdInvalid: "Không nhập được, vui lòng thử lại",
} as const;

// Câu lỗi dòng của riêng nhập Excel (câu dùng chung với pricing / courts lấy từ PRICING_MESSAGES,
// COURT_MESSAGES, withinHoursMessage, SPORT_INACTIVE_MESSAGE)
// Liệt kê tối đa MAX_LISTED_ROWS dòng trong một thông báo, phần còn lại ghi "và X dòng khác" (giữ
// phản hồi nhỏ khi file có rất nhiều dòng liên quan nhau)
export const MAX_LISTED_ROWS = 5;
export const listRows = (rows: number[]): string => {
  const shown = rows.slice(0, MAX_LISTED_ROWS).join(", ");
  const more = rows.length - MAX_LISTED_ROWS;
  return more > 0 ? `${shown} và ${more} dòng khác` : shown;
};

export const ROW_MESSAGES = {
  cellInvalidType: "Ô có kiểu dữ liệu không hợp lệ",
  cellFormulaError: "Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel",
  cellFormulaNoValue: "Ô chứa công thức chưa có kết quả, vui lòng dán dạng giá trị (Paste Values)",
  cellTooLong: `Ô quá dài (tối đa ${dotted(IMPORT_LIMITS.maxCellChars)} ký tự)`,
  priceNotNumber: "Giá phải là ô số",
  dayInvalid: "Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật",
  exampleRow: "Dòng ví dụ, vui lòng xoá trước khi nhập",
  duplicateCourt: (rows: number[]) => `Tên sân con bị trùng với dòng ${listRows(rows)}`,
  courtOtherSport: (sportName: string) =>
    `Sân con đã có với môn ${sportName}; đổi môn ở trang Cụm sân`,
  courtNearDuplicate: (name: string) =>
    `Tên sân con gần trùng với '${name}' đã có trong cụm, hãy ghi đúng tên`,
  sportNotFound: (name: string) => `Không tìm thấy môn '${name}'`,
  courtNotFound: (name: string) =>
    `Không tìm thấy sân con '${name}' trong cụm hoặc trong sheet Sân con`,
  overlap: (rows: number[]) => `Khung giờ bị chồng với dòng ${listRows(rows)}`,
} as const;

// ----- Lỗi cấp file -----

export type ImportFileCode =
  | "IMPORT_NOT_XLSX"
  | "IMPORT_FILE_TOO_LARGE"
  | "IMPORT_UNREADABLE"
  | "IMPORT_TEMPLATE_MISMATCH"
  | "IMPORT_TOO_MANY_ROWS"
  | "IMPORT_EMPTY";

const FILE_ERRORS: Record<ImportFileCode, { status: number; message: string }> = {
  IMPORT_NOT_XLSX: { status: 415, message: IMPORT_MESSAGES.notXlsx },
  IMPORT_FILE_TOO_LARGE: { status: 413, message: IMPORT_MESSAGES.tooLarge },
  IMPORT_UNREADABLE: { status: 422, message: IMPORT_MESSAGES.unreadable },
  IMPORT_TEMPLATE_MISMATCH: { status: 422, message: IMPORT_MESSAGES.templateMismatch },
  IMPORT_TOO_MANY_ROWS: { status: 422, message: IMPORT_MESSAGES.tooManyRows },
  IMPORT_EMPTY: { status: 422, message: IMPORT_MESSAGES.empty },
};

// Lý do chi tiết chỉ để ghi log (không bao giờ có nội dung ô / tên file)
export type ImportFileReason = "TIMEOUT" | "CLIENT_CLOSED";

export class ImportFileError extends AppError {
  constructor(
    code: ImportFileCode,
    public readonly reason?: ImportFileReason,
  ) {
    super(FILE_ERRORS[code].status, code, FILE_ERRORS[code].message);
    this.name = "ImportFileError";
  }
}

export const importExpired = () =>
  new AppError(410, "IMPORT_PREVIEW_EXPIRED", IMPORT_MESSAGES.expired);
export const importStale = () => new AppError(409, "IMPORT_STALE", IMPORT_MESSAGES.stale);
export const importConfirmInProgress = () =>
  new AppError(409, "IMPORT_IN_PROGRESS", IMPORT_MESSAGES.confirmInProgress);

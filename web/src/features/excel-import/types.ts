// Kiểu dữ liệu API nhập Excel (design excel-import 3.4, 3.5). Chỉ là khai báo, không được kiểm tra
// lúc chạy. Giờ "HH:mm" giờ Việt Nam ("24:00" là cuối ngày); giá là chuỗi Decimal.

export type ImportSheet = "Sân con" | "Bảng giá";
export type CourtStatus = "NEW" | "REPLACE" | "UNCHANGED";
export type WarningCode =
  "PRICE_GAP" | "DAY_EMPTIED" | "COURT_INACTIVE" | "VENUE_INACTIVE" | "UPCOMING_BOOKINGS";

export type RowError = { sheet: ImportSheet; row: number; column: string | null; message: string };

export type PlanWarning = {
  /** Rỗng với cảnh báo của cả cụm (VENUE_INACTIVE). */
  courtName: string;
  dayOfWeek: number | null;
  code: WarningCode;
  message: string;
};

export type PreviewRule = { startTime: string; endTime: string; pricePerHour: string };
export type PreviewGap = { startTime: string; endTime: string };
export type PreviewDay = { dayOfWeek: number; rules: PreviewRule[]; gaps: PreviewGap[] };

export type PreviewCourt = {
  name: string;
  sportName: string;
  isActive: boolean;
  status: CourtStatus;
  ruleCountBefore: number;
  ruleCountAfter: number;
  upcomingBookingCount: number;
  /** Chỉ có với NEW / REPLACE (UNCHANGED: mảng rỗng). */
  days: PreviewDay[];
};

export type PreviewSummary = {
  courtsCreated: number;
  courtsReplaced: number;
  rulesWritten: number;
  courtsUnchanged: number;
  /** Số DÒNG có lỗi (khớp câu "Có N dòng lỗi"). */
  errorCount: number;
  warningCount: number;
};

/** POST /api/admin/imports/venues/:venueId/preview → data. */
export type PreviewData = {
  /** null khi có lỗi dòng hoặc không có thay đổi nào. */
  previewId: string | null;
  expiresAt: string | null;
  venue: {
    id: number;
    name: string;
    slug: string;
    openTime: string;
    closeTime: string;
    isActive: boolean;
  };
  summary: PreviewSummary;
  courts: PreviewCourt[];
  errors: RowError[];
  /** Số LỖI không được trả (API giữ 500 lỗi đầu). */
  errorsTruncated: number;
  warnings: PlanWarning[];
  /** true: tài khoản demo, chỉ xem trước được (xác nhận sẽ bị 403). Có cả khi lỗi dòng / previewId null. */
  readOnly: boolean;
};

/** POST /api/admin/imports/confirm → data. */
export type ConfirmResult = {
  venueId: number;
  courtsCreated: number;
  courtsReplaced: number;
  rulesWritten: number;
};

/** Kết luận từ dữ liệu xem trước (design 5.1). */
export type PreviewOutcome = "errors" | "noChange" | "ready";

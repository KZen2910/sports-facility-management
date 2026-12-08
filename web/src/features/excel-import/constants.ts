// Hằng số của chức năng nhập Excel. Chép đúng từ API (api/src/modules/admin-imports/imports.messages.ts
// IMPORT_LIMITS); constants.test.ts đọc file đó và so lại để hai bên không lệch nhau.

export const MIB = 1024 * 1024;

/** Dung lượng tối đa của file tải lên (1 MB). */
export const MAX_FILE_BYTES = MIB;
export const MAX_COURT_ROWS = 50;
export const MAX_PRICE_ROWS = 2_000;
/** Thời gian giữ bản xem trước (phút). */
export const PREVIEW_TTL_MINUTES = 30;
/** Số lỗi dòng API trả về tối đa (phần dư nằm trong errorsTruncated). */
export const MAX_ERRORS = 500;
/** Còn ≤ ngần này thì chú thích hết hạn đổi sang màu cảnh báo. */
export const EXPIRY_WARNING_MS = 5 * 60_000;

export const IMPORT_FILE_EXTENSION = ".xlsx";
export const TEMPLATE_FALLBACK_NAME = "mau-nhap.xlsx";

export const importPath = (venueId?: number | null): string =>
  venueId ? `/admin/import?venueId=${venueId}` : "/admin/import";
export const pricingPath = (venueId: number): string => `/admin/pricing?venueId=${venueId}`;

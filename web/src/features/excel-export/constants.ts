// Hằng số của chức năng xuất Excel, không phụ thuộc thư viện nào (bài hướng dẫn nạp file này).
// Chép đúng từ API (api/src/modules/admin-exports); constants.parity.test.ts so lại từng giá trị.

/** Số ngày tối đa một file (tính cả hai đầu). */
export const MAX_EXPORT_DAYS = 92;

/** Tên 6 sheet theo thứ tự (exports.view.ts SHEET_NAMES). */
export const EXPORT_SHEET_NAMES = [
  "Thông tin",
  "Doanh thu theo ngày",
  "Doanh thu theo cụm",
  "Doanh thu theo môn",
  "Lấp đầy theo khung giờ",
  "Danh sách đơn",
] as const;

export const EXPORT_SHEET_COUNT = EXPORT_SHEET_NAMES.length;

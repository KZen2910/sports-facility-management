import { isApiError } from "@/lib/api";

// Câu lỗi của trang tổng quan (design 2.7, ui-design "Trạng thái"). Mỗi khối một câu riêng + mô tả
// chung, không hiện mã HTTP hay chữ kỹ thuật. 404 VENUE_NOT_FOUND không phải lỗi khối: trang báo toast
// một lần rồi về "Tất cả cụm sân".

export const BLOCK_ERROR_TITLES = {
  revenue: "Không tải được số liệu doanh thu",
  today: "Không tải được số đơn hôm nay",
  occupancy: "Không tải được tỷ lệ lấp đầy",
  overdue: "Không tải được việc quá hạn",
} as const;

export const BLOCK_ERROR_DESCRIPTION = "Kiểm tra kết nối mạng rồi bấm Thử lại.";
export const VENUE_NOT_FOUND_TOAST = "Không tìm thấy cụm sân, đang hiện tất cả";
export const VENUE_LIST_ERROR = "Không tải được danh sách cụm";

export const isVenueNotFound = (error: unknown): boolean =>
  isApiError(error) && error.code === "VENUE_NOT_FOUND";

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

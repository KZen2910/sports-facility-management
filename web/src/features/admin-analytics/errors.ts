import { isApiError } from "@/lib/api";

// Câu lỗi của trang Thống kê (design 2.13, AC-02.8, AC-03.3). Mỗi khối một câu "Không tải được <tên
// khối>" + mô tả chung; không hiện mã HTTP hay chữ kỹ thuật. 404 cụm / môn không phải lỗi khối: trang
// báo toast một lần rồi về "Tất cả".

export const BLOCK_ERROR_TITLES = {
  summary: "Không tải được chỉ số",
  occupancyCard: "Không tải được tỷ lệ lấp đầy",
  timeseries: "Không tải được biểu đồ theo thời gian",
  breakdown: "Không tải được doanh thu theo cụm, môn, sân",
  occupancy: "Không tải được tỷ lệ lấp đầy",
  customers: "Không tải được số khách",
  costCategory: "Không tải được chi phí theo danh mục",
} as const;

export const FILTER_NOT_FOUND_TOAST = "Không tìm thấy cụm sân / môn, đang hiện tất cả";
export const VENUE_LIST_ERROR = "Không tải được danh sách cụm";
export const SPORT_LIST_ERROR = "Không tải được danh sách môn";

export const isFilterNotFound = (error: unknown): boolean =>
  isApiError(error) && (error.code === "VENUE_NOT_FOUND" || error.code === "SPORT_NOT_FOUND");

/** Câu thay cho mô tả mặc định khi API báo đang bận (TB-1): 429 / 503 sau khi đã thử lại. */
export const BUSY_MESSAGE = "Hệ thống đang bận, vui lòng thử lại";

/** Backend giới hạn số truy vấn thống kê chạy cùng lúc: 429 TOO_MANY_REQUESTS hoặc 503 SERVER_BUSY. */
export const isServerBusy = (error: unknown): boolean =>
  isApiError(error) && (error.code === "TOO_MANY_REQUESTS" || error.code === "SERVER_BUSY");

export const isForbidden = (error: unknown): boolean =>
  isApiError(error) && error.code === "FORBIDDEN";

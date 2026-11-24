// Ghi URL phía trình duyệt mà không render lại trên server: Next đồng bộ useSearchParams theo
// history.pushState / replaceState. push = thêm một mục lịch sử (đổi bộ lọc, trang); replace = không
// thêm (mở / đóng bảng chi tiết).

export const pushUrl = (href: string): void => window.history.pushState(null, "", href);
export const replaceUrl = (href: string): void => window.history.replaceState(null, "", href);

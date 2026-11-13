// Phân trang dùng chung (venue-browse AC-02.6, my-account TL-9).
// Trang vượt số trang → trang cuối; không có dữ liệu → trang 1, totalPages 0.
export const clampPage = (page: number, total: number, pageSize: number) => {
  const totalPages = Math.ceil(total / pageSize);
  return { totalPages, actualPage: total === 0 ? 1 : Math.min(page, totalPages) };
};

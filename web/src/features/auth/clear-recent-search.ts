// Đăng xuất xoá "Gần đây" của khung Tìm nhanh (ux-power BR-07). Tách thành file lá nhỏ (không import
// gì từ features/quick-search) để JS ban đầu của trang công khai không kéo theo khung tìm (BR-19).

/** Tiền tố khoá localStorage của "Gần đây"; quick-search/recent.ts thêm mã người dùng phía sau. */
export const RECENT_PREFIX = "sfm:quick-search:recent:";

/** Xoá "Gần đây" của MỌI người dùng đã dùng trình duyệt này. localStorage lỗi → bỏ qua im lặng. */
export function clearAllRecent(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(RECENT_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Bỏ qua: đăng xuất vẫn phải hoàn tất
  }
}

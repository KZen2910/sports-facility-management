// Trạng thái thu gọn của sidebar /admin (ui-shell US-01). Lưu bằng cookie để SERVER render đúng bề
// rộng ngay trong HTML (khu /admin là force-dynamic) → không nháy, CLS 0, không thêm byte nào cho
// trang công khai. Cookie chỉ ghi nhớ giao diện của trình duyệt này, không phải dữ liệu nhạy cảm.

export const SIDEBAR_COOKIE = "sfc-sidebar";
export const SIDEBAR_COOKIE_PATH = "/admin";
const COLLAPSED_VALUE = "collapsed";
const ONE_YEAR_SECONDS = 31536000;

/** Chỉ đúng chuỗi `collapsed` mới là thu gọn; thiếu hoặc giá trị lạ → mở rộng. */
export function parseSidebarCookie(value: string | null | undefined): boolean {
  return value === COLLAPSED_VALUE;
}

/** Chuỗi ghi vào document.cookie. Mở rộng = xoá cookie (về mặc định). */
export function sidebarCookieString(collapsed: boolean, secure: boolean): string {
  const base = `${SIDEBAR_COOKIE}=${collapsed ? COLLAPSED_VALUE : ""}; Path=${SIDEBAR_COOKIE_PATH}; SameSite=Lax`;
  const age = collapsed ? ONE_YEAR_SECONDS : 0;
  return `${base}; Max-Age=${age}${secure ? "; Secure" : ""}`;
}

/** Ghi cookie; bị chặn / lỗi thì bỏ qua lặng lẽ (trạng thái vẫn giữ trong phiên bằng state React). */
export function writeSidebarCookie(collapsed: boolean): void {
  try {
    document.cookie = sidebarCookieString(collapsed, window.location.protocol === "https:");
  } catch {
    // Không lưu được: tải lại sẽ về mở rộng (AC-01.6)
  }
}

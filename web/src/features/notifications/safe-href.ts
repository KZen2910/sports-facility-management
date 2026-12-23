/**
 * Chỉ điều hướng tới đường dẫn trong web: bắt đầu bằng "/" và KHÔNG phải "//" (cùng giao thức, khác miền).
 * Từ chối thêm "\" (trình duyệt coi "/\evil.com" như "//evil.com") và ký tự điều khiển. `href` do máy chủ
 * dựng nhưng web vẫn không tin (notification-center design 4, 5).
 */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string") return false;
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  return !/[\\\u0000-\u001f\u007f]/.test(href);
}

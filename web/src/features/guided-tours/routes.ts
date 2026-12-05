// Đường dẫn của bài hướng dẫn. Bài chỉ được tự đổi URL tới TourHref (trang tĩnh, không tham số ghi dữ
// liệu) hoặc href đã qua isSafeBookingHref (BR-02, design 4.11).

export type RoutePattern =
  | "/venues"
  | "/venues/[slug]"
  | "/booking/new"
  | "/account/bookings"
  | "/staff"
  | "/staff/scan"
  | "/staff/tasks"
  | "/admin/pricing"
  | "/admin/bookings"
  | "/admin/tasks";

/** Đường dẫn tĩnh bài được tự mở. */
export type TourHref =
  | "/venues"
  | "/account/bookings"
  | "/staff"
  | "/staff/scan"
  | "/staff/tasks"
  | "/admin/pricing"
  | "/admin/bookings"
  | "/admin/tasks";

const cleanPath = (pathname: string): string =>
  pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

/** Đường dẫn có khớp mẫu không: "/venues/abc" khớp "/venues/[slug]", "/venues/abc/x" thì không. */
export function matchRoute(pattern: RoutePattern, pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = cleanPath(pathname);
  if (pattern === "/venues/[slug]") return /^\/venues\/[^/]+$/.test(path);
  return path === pattern;
}

const SAFE_BOOKING_HREF = /^\/booking\/new\?courtId=\d{1,9}&date=\d{4}-\d{2}-\d{2}$/;

/** Chỉ nhận đúng dạng /booking/new?courtId=<số>&date=<YYYY-MM-DD> (không `//`, không scheme, không thừa tham số). */
export const isSafeBookingHref = (href: string | null | undefined): href is string =>
  typeof href === "string" && SAFE_BOOKING_HREF.test(href);

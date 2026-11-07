/** Link giữa /login và /register mang theo `next` (Q-QA-11); next được lọc lại bằng safeNext khi dùng. */
export function authLink(path: "/login" | "/register", next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}

/** Đọc `next` từ searchParams của page (có thể là mảng khi URL lặp tham số). */
export function readNext(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && first.length > 0 ? first : null;
}

/**
 * Link "Đăng nhập" trên thanh điều hướng: quay lại trang đang xem sau khi đăng nhập.
 * Trang chủ và chính /login, /register thì không cần next. Giá trị này vẫn được lọc bằng safeNext
 * (theo vai trò, chống open redirect) khi đăng nhập xong, như mọi giá trị next khác.
 */
export function loginLinkFrom(pathname: string | null): string {
  const isAuthPage = (page: string) => pathname === page || pathname?.startsWith(`${page}/`);
  if (!pathname || pathname === "/" || isAuthPage("/login") || isAuthPage("/register")) {
    return "/login";
  }
  return authLink("/login", pathname);
}

/** Link giữa /login và /register mang theo `next` (Q-QA-11); next được lọc lại bằng safeNext khi dùng. */
export function authLink(path: "/login" | "/register", next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}

/** Đọc `next` từ searchParams của page (có thể là mảng khi URL lặp tham số). */
export function readNext(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && first.length > 0 ? first : null;
}

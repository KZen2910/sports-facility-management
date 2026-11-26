// Khổ ngang của thanh trên cùng và chân trang (fix/admin-full-width).
// - Trang công khai giữ khổ hẹp 1024px (max-w-5xl) như cũ: không đổi bố cục, không ảnh hưởng Lighthouse.
// - Khu riêng (/admin, /staff, /account) dùng khổ rộng tới 1920px, cùng khung với AdminShell, để logo
//   thẳng hàng menu quản trị và tên tài khoản sát mép phải nội dung.
// Hằng class viết đầy đủ (không ghép chuỗi) để Tailwind quét được.

/** Tiền tố đường dẫn khu riêng dùng khổ rộng. */
export const WIDE_AREA_PREFIXES = ["/admin", "/staff", "/account"] as const;

/** Khung rộng dùng chung cho AdminShell, header và footer khu riêng. */
export const WIDE_FRAME_CLASS = "mx-auto w-full max-w-[1920px]";

/** Lề ngang khu riêng: 16px trên điện thoại, 32px từ 1024px (khớp lề trang quản trị lg:px-8). */
export const WIDE_GUTTER_CLASS = "px-4 lg:px-8";

const NARROW_CLASS = "mx-auto w-full max-w-5xl px-4";
const WIDE_CLASS = `${WIDE_FRAME_CLASS} ${WIDE_GUTTER_CLASS}`;

/** Đường dẫn có thuộc khu riêng không ("/admin", "/admin/tasks"; không tính "/administrator"). */
export function isWideAreaPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return WIDE_AREA_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Class khổ ngang (max-width + lề) theo đường dẫn. */
export function siteWidthClass(pathname: string | null | undefined): string {
  return isWideAreaPath(pathname) ? WIDE_CLASS : NARROW_CLASS;
}

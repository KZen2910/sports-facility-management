// Quyền vào từng khu vực giao diện (BR-11, BR-12, BR-15).
// Lớp này chỉ để điều hướng cho dễ dùng; quyền thật do API kiểm tra (requireAuth, requireRole).

export const ROLES = ["CUSTOMER", "STAFF", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && (ROLES as readonly string[]).includes(value);

/** Tên vai trò hiển thị cho người dùng. */
export const ROLE_LABEL: Record<Role, string> = {
  CUSTOMER: "Khách hàng",
  STAFF: "Nhân viên",
  ADMIN: "Quản lý",
};

const DEFAULT_PATH: Record<Role, string> = {
  CUSTOMER: "/",
  STAFF: "/staff",
  ADMIN: "/admin",
};

/** Trang mặc định sau khi đăng nhập theo vai trò (BR-11). */
export const defaultPathFor = (role: Role): string => DEFAULT_PATH[role];

/** Khu vực cần đăng nhập, xếp từ cụ thể tới chung (đường dẫn con đứng trước đường dẫn cha). */
const PROTECTED_AREAS: ReadonlyArray<{ prefix: string; roles: readonly Role[] }> = [
  { prefix: "/account/bookings", roles: ["CUSTOMER"] },
  { prefix: "/account/notifications", roles: ["CUSTOMER"] },
  { prefix: "/account", roles: ROLES },
  { prefix: "/booking", roles: ["CUSTOMER"] },
  { prefix: "/staff", roles: ["STAFF", "ADMIN"] },
  { prefix: "/admin", roles: ["ADMIN"] },
];

/** So khớp theo đoạn đường dẫn: "/admin" khớp "/admin", "/admin/x" nhưng không khớp "/administrator". */
const matchesPrefix = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Khu vực mà đường dẫn thuộc về; null nếu là trang công khai. */
export const protectedAreaOf = (pathname: string) =>
  PROTECTED_AREAS.find((area) => matchesPrefix(pathname, area.prefix)) ?? null;

/**
 * Vai trò (null = chưa đăng nhập) có được vào đường dẫn này không (bảng BR-15).
 * Trang không thuộc khu vực nào là trang công khai: ai cũng vào được.
 */
export function canAccess(role: Role | null, pathname: string): boolean {
  const area = protectedAreaOf(pathname);
  if (!area) return true;
  return role !== null && area.roles.includes(role);
}

// Gốc giả chỉ để phân tích đường dẫn tương đối; kết quả khác gốc này nghĩa là trỏ ra ngoài.
const PARSE_BASE = "http://web.invalid";
const AUTH_PAGES = ["/login", "/register", "/forgot-password"];

/**
 * Trang được chuyển tới sau khi đăng nhập / đăng ký (BR-12, chống open redirect).
 * Chỉ nhận đường dẫn nội bộ bắt đầu bằng "/" (không phải "//" hay "/\", kể cả dạng mã hoá %2F, %5C,
 * không có ký tự điều khiển) mà vai trò được phép vào; ngược lại trả trang mặc định BR-11.
 */
export function safeNext(next: string | null | undefined, role: Role): string {
  const fallback = defaultPathFor(role);
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  // Trình duyệt bỏ qua tab / xuống dòng trong URL ("/\t/evil.com" thành "//evil.com") và coi dấu gạch ngược như "/".
  if (/[\u0000-\u001f\u007f\\]/.test(next) || next.startsWith("//")) return fallback;

  let url: URL;
  try {
    url = new URL(next, PARSE_BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== PARSE_BASE) return fallback;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return fallback;
  }
  if (decodedPath.startsWith("//") || decodedPath.includes("\\")) return fallback;
  // Kiểm tra trên đường dẫn đã giải mã: "/%61dmin" trình duyệt / Next hiểu là "/admin".
  if (AUTH_PAGES.some((page) => matchesPrefix(decodedPath, page))) return fallback;
  if (!canAccess(role, decodedPath)) return fallback;

  return `${url.pathname}${url.search}${url.hash}`;
}

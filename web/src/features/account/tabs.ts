import type { Role } from "@/lib/roles";

// Các tab của /account (account-tabs 4.2, 9.7). Mỗi tab là một route riêng; thứ tự theo BR-01.
// Hàm thuần: test không cần DOM. Quyền thật do API kiểm tra, lớp này chỉ để ẩn tab thừa.

export type AccountTabSlug =
  "profile" | "password" | "sessions" | "notifications" | "ai" | "bookings";

export type AccountTab = {
  slug: AccountTabSlug;
  label: string;
  /** Thiếu = mọi vai trò. */
  roles?: readonly Role[];
};

export const ACCOUNT_TABS: readonly AccountTab[] = [
  { slug: "profile", label: "Thông tin cá nhân" },
  { slug: "password", label: "Đổi mật khẩu" },
  { slug: "sessions", label: "Phiên đăng nhập" },
  { slug: "notifications", label: "Thông báo", roles: ["CUSTOMER"] },
  { slug: "ai", label: "Kết nối ứng dụng AI" },
  { slug: "bookings", label: "Đơn đặt", roles: ["CUSTOMER"] },
];

export const accountTabHref = (slug: AccountTabSlug): string => `/account/${slug}`;

/** Các tab mà vai trò này được thấy. */
export const tabsFor = (role: Role): AccountTab[] =>
  ACCOUNT_TABS.filter((tab) => !tab.roles || tab.roles.includes(role));

/**
 * Tab đang mở theo đường dẫn (khớp tiền tố: `/account/bookings?tab=past` hay `/account/bookings/x`
 * vẫn là "bookings"). `/account/abc` hoặc `/account` → null.
 */
export function activeTab(pathname: string): AccountTabSlug | null {
  const path = pathname.split(/[?#]/)[0] ?? "";
  const found = ACCOUNT_TABS.find((tab) => {
    const href = accountTabHref(tab.slug);
    return path === href || path.startsWith(`${href}/`);
  });
  return found?.slug ?? null;
}

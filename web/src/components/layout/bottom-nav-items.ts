import type { LucideIcon } from "lucide-react";
import { CalendarCheck, CalendarDays, Inbox, ListChecks, Search, UserRound } from "lucide-react";
import type { Role } from "@/lib/roles";

// Mục của thanh điều hướng đáy (đợt 4, mục 4.1). Hàm thuần, không phụ thuộc React để test dễ.

export type BottomNavItem = { href: string; label: string; icon: LucideIcon };

const FIND_VENUES: BottomNavItem = { href: "/venues", label: "Tìm sân", icon: Search };
const MY_BOOKINGS: BottomNavItem = {
  href: "/account/bookings",
  label: "Đơn của tôi",
  icon: CalendarDays,
};
const TODAY: BottomNavItem = { href: "/staff", label: "Lịch hôm nay", icon: CalendarCheck };
const INBOX: BottomNavItem = { href: "/staff/inbox", label: "Hộp thư", icon: Inbox };
const MY_TASKS: BottomNavItem = { href: "/staff/tasks", label: "Việc của tôi", icon: ListChecks };
const ACCOUNT: BottomNavItem = { href: "/account", label: "Tài khoản", icon: UserRound };
const LOGIN: BottomNavItem = { href: "/login", label: "Tài khoản", icon: UserRound };

/** Số mục cố định (3) ở mọi vai trò: dùng cho khung giữ chỗ khi đang tải. */
export const BOTTOM_NAV_SLOTS = 3;

/** Trang không hiện thanh đáy: đặt sân (đã có thanh xác nhận dính đáy), đăng nhập, đăng ký. */
const HIDDEN_PREFIXES = ["/booking", "/login", "/register"] as const;

const matches = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * Thanh đáy có hiện ở đường dẫn và vai trò này không. Quản lý (ADMIN) không có thanh đáy: đã có ngăn
 * kéo menu ở khu quản trị, nên cả /admin/* cũng ẩn dù chưa biết vai trò (đang tải).
 */
export function isBottomNavVisible(
  pathname: string | null | undefined,
  role: Role | null,
): boolean {
  if (role === "ADMIN") return false;
  if (!pathname) return true;
  if (matches(pathname, "/admin")) return false;
  return !HIDDEN_PREFIXES.some((prefix) => matches(pathname, prefix));
}

/** Mục theo vai trò; chưa đăng nhập (null) giống khách, "Tài khoản" trỏ về /login. Admin: rỗng. */
export function bottomNavItemsFor(role: Role | null): BottomNavItem[] {
  switch (role) {
    case "ADMIN":
      return [];
    case "STAFF":
      return [TODAY, INBOX, MY_TASKS, ACCOUNT];
    case "CUSTOMER":
      return [FIND_VENUES, MY_BOOKINGS, ACCOUNT];
    default:
      return [FIND_VENUES, MY_BOOKINGS, LOGIN];
  }
}

/**
 * Mục đang ở: khớp đường dẫn dài nhất trong danh sách, để "/account" không sáng khi đang ở
 * "/account/bookings" và "/venues" sáng cả ở "/venues/<slug>".
 */
export function activeBottomNavHref(
  pathname: string | null | undefined,
  items: readonly BottomNavItem[],
): string | null {
  if (!pathname) return null;
  const hits = items.filter((item) => matches(pathname, item.href));
  if (hits.length === 0) return null;
  return hits.reduce((best, item) => (item.href.length > best.href.length ? item : best)).href;
}

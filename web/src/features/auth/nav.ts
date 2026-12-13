import type { Role } from "@/lib/roles";

export type NavItem = { href: string; label: string };

const PROFILE: NavItem = { href: "/account/profile", label: "Hồ sơ" };
const STAFF_ITEMS: NavItem[] = [
  { href: "/staff", label: "Lịch sân hôm nay" },
  { href: "/staff/inbox", label: "Hộp thư" },
  { href: "/staff/scan", label: "Quét mã check-in" },
  { href: "/staff/tasks", label: "Việc của tôi" },
];

const MENU: Record<Role, NavItem[]> = {
  CUSTOMER: [{ href: "/account/bookings", label: "Đơn của tôi" }, PROFILE],
  STAFF: [...STAFF_ITEMS, PROFILE],
  // Quản lý vào được cả khu nhân viên (BR-15)
  ADMIN: [{ href: "/admin", label: "Tổng quan" }, ...STAFF_ITEMS, PROFILE],
};

/** Mục trong menu người dùng trên thanh điều hướng, theo vai trò. */
export const menuItemsFor = (role: Role): NavItem[] => MENU[role];

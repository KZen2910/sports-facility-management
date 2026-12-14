// Menu khu vực quản trị (BR-01, AC-01.1, AC-01.2).

export type AdminNavItem = {
  href: string;
  label: string;
  /** Mục chưa làm: hiện mờ, nhãn "Sắp có", không phải link (Q8). */
  comingSoon?: boolean;
};

/** 8 mục theo mục 3 docs/plan.md, thêm "Cài đặt" (seasonal-themes). Mục có trang thật bỏ `comingSoon` khi làm xong. */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  { href: "/admin", label: "Tổng quan" },
  { href: "/admin/analytics", label: "Thống kê" },
  { href: "/admin/venues", label: "Cụm sân" },
  { href: "/admin/pricing", label: "Bảng giá" },
  { href: "/admin/bookings", label: "Đơn đặt sân" },
  { href: "/admin/calendar", label: "Lịch tổng" },
  { href: "/admin/tasks", label: "Công việc" },
  { href: "/admin/staff", label: "Nhân viên" },
  { href: "/admin/customers", label: "Khách hàng" },
  { href: "/admin/settings", label: "Cài đặt" },
];

/**
 * Mục đang mở: "/admin" chỉ khớp đúng trang Tổng quan; mục khác khớp cả trang con
 * ("/admin/venues/12" → "Cụm sân") nhưng không khớp "/admin/venuesx".
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Mục đang mở theo đường dẫn, hoặc undefined. */
export const activeNavItem = (pathname: string): AdminNavItem | undefined =>
  ADMIN_NAV.find((item) => !item.comingSoon && isNavItemActive(pathname, item.href));

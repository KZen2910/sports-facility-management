import { describe, expect, it } from "vitest";
import { ADMIN_NAV, activeNavItem, isNavItemActive } from "./nav-items";

// TC-200, TC-202 (AC-01.1, AC-01.2, BR-01, Q8); TC-424 (seasonal-themes: mục "Cài đặt" → /admin/settings, chỉ trong menu Quản lý)
describe("menu quản trị", () => {
  it("8 mục theo docs/plan.md + Thống kê (admin-analytics TC-1246) + Cài đặt, đúng thứ tự", () => {
    expect(ADMIN_NAV.map((item) => item.label)).toEqual([
      "Tổng quan",
      "Thống kê",
      "Cụm sân",
      "Bảng giá",
      "Đơn đặt sân",
      "Lịch tổng",
      "Công việc",
      "Nhân viên",
      "Khách hàng",
      "Cài đặt",
    ]);
  });

  it("tasks FE-4: mọi mục đã có trang (không còn 'Sắp có')", () => {
    expect(ADMIN_NAV.filter((item) => !item.comingSoon).map((item) => item.href)).toEqual([
      "/admin",
      "/admin/analytics",
      "/admin/venues",
      "/admin/pricing",
      "/admin/bookings",
      "/admin/calendar",
      "/admin/tasks",
      "/admin/staff",
      "/admin/customers",
      "/admin/settings",
    ]);
  });

  it.each([
    ["/admin", "Tổng quan"],
    ["/admin/analytics", "Thống kê"],
    ["/admin/analytics/expenses", "Thống kê"],
    ["/admin/venues", "Cụm sân"],
    ["/admin/venues/new", "Cụm sân"],
    ["/admin/venues/12", "Cụm sân"],
    ["/admin/pricing", "Bảng giá"],
    ["/admin/bookings", "Đơn đặt sân"],
    ["/admin/calendar", "Lịch tổng"],
    ["/admin/tasks", "Công việc"],
    ["/admin/staff", "Nhân viên"],
    ["/admin/customers", "Khách hàng"],
    ["/admin/settings", "Cài đặt"],
  ])("%s → mục đang mở %s", (pathname, label) => {
    expect(activeNavItem(pathname)?.label).toBe(label);
  });

  it("không đánh dấu nhầm", () => {
    expect(isNavItemActive("/admin/venues", "/admin")).toBe(false);
    expect(isNavItemActive("/admin/venuesx", "/admin/venues")).toBe(false);
    expect(isNavItemActive("/admin/pricingx", "/admin/pricing")).toBe(false);
    expect(isNavItemActive("/admin/tasksx", "/admin/tasks")).toBe(false);
  });
});

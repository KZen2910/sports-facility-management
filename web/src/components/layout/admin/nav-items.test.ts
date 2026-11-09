import { describe, expect, it } from "vitest";
import { ADMIN_NAV, activeNavItem, isNavItemActive } from "./nav-items";

// TC-200, TC-202 (AC-01.1, AC-01.2, BR-01, Q8)
describe("menu quản trị", () => {
  it("đủ 8 mục theo docs/plan.md, đúng thứ tự", () => {
    expect(ADMIN_NAV.map((item) => item.label)).toEqual([
      "Tổng quan",
      "Cụm sân",
      "Bảng giá",
      "Đơn đặt sân",
      "Lịch tổng",
      "Công việc",
      "Nhân viên",
      "Khách hàng",
    ]);
  });

  it("Tổng quan, Cụm sân, Bảng giá có trang; các mục còn lại là 'Sắp có' (pricing AC-01.7)", () => {
    expect(ADMIN_NAV.filter((item) => !item.comingSoon).map((item) => item.href)).toEqual([
      "/admin",
      "/admin/venues",
      "/admin/pricing",
    ]);
  });

  it.each([
    ["/admin", "Tổng quan"],
    ["/admin/venues", "Cụm sân"],
    ["/admin/venues/new", "Cụm sân"],
    ["/admin/venues/12", "Cụm sân"],
    ["/admin/pricing", "Bảng giá"],
  ])("%s → mục đang mở %s", (pathname, label) => {
    expect(activeNavItem(pathname)?.label).toBe(label);
  });

  it("không đánh dấu nhầm", () => {
    expect(isNavItemActive("/admin/venues", "/admin")).toBe(false);
    expect(isNavItemActive("/admin/venuesx", "/admin/venues")).toBe(false);
    expect(isNavItemActive("/admin/pricingx", "/admin/pricing")).toBe(false);
    expect(activeNavItem("/admin/bookings")).toBeUndefined();
  });
});

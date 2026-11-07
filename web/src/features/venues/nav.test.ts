import { describe, expect, it } from "vitest";
import {
  ADMIN_NAV,
  activeNavItem,
  isNavItemActive,
  readVenueListState,
  venueListSearch,
} from "./nav";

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

  it("chỉ Tổng quan và Cụm sân có trang; các mục còn lại là 'Sắp có'", () => {
    expect(ADMIN_NAV.filter((item) => !item.comingSoon).map((item) => item.href)).toEqual([
      "/admin",
      "/admin/venues",
    ]);
  });

  it.each([
    ["/admin", "Tổng quan"],
    ["/admin/venues", "Cụm sân"],
    ["/admin/venues/new", "Cụm sân"],
    ["/admin/venues/12", "Cụm sân"],
  ])("%s → mục đang mở %s", (pathname, label) => {
    expect(activeNavItem(pathname)?.label).toBe(label);
  });

  it("không đánh dấu nhầm", () => {
    expect(isNavItemActive("/admin/venues", "/admin")).toBe(false);
    expect(isNavItemActive("/admin/venuesx", "/admin/venues")).toBe(false);
    expect(activeNavItem("/admin/pricing")).toBeUndefined();
  });
});

// TC-208 (BR-12): bộ lọc nằm trên URL
describe("bộ lọc danh sách cụm sân trên URL", () => {
  const read = (query: string) => readVenueListState(new URLSearchParams(query));

  it("mặc định: Tất cả, trang 1, không tìm", () => {
    expect(read("")).toEqual({ q: "", status: "all", page: 1 });
  });

  it("đọc đủ tham số, cắt khoảng trắng ô tìm", () => {
    expect(read("q=%20sao%20&status=inactive&page=3")).toEqual({
      q: "sao",
      status: "inactive",
      page: 3,
    });
  });

  it("giá trị sai thì dùng mặc định của riêng ô đó", () => {
    expect(read(`q=${"a".repeat(101)}&status=deleted&page=-2`)).toEqual({
      q: "",
      status: "all",
      page: 1,
    });
    expect(read("status=active&page=abc")).toEqual({ q: "", status: "active", page: 1 });
  });

  it("ghi URL gọn, bỏ giá trị mặc định", () => {
    expect(venueListSearch({ q: "", status: "all", page: 1 })).toBe("");
    expect(venueListSearch({ q: "sao mai", status: "active", page: 2 })).toBe(
      "?q=sao+mai&status=active&page=2",
    );
    expect(venueListSearch({ tab: "sports" })).toBe("?tab=sports");
  });
});

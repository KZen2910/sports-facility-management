import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_LIMIT, catalogFor, filterCatalog } from "./catalog";

// ux-power TC-177 (BR-04, AC-02.3): danh mục chỉ điều hướng, Nhân viên không có lối vào /admin/*.

describe("catalog", () => {
  it("mọi mục chỉ có đích điều hướng, không có hành động ghi", () => {
    for (const item of CATALOG) {
      expect(item.href.startsWith("/")).toBe(true);
      // Không có đường dẫn ghi / xoá: huỷ, check-in thật nằm ở màn hình có hộp xác nhận
      expect(new URL(item.href, "http://x").pathname).not.toMatch(/cancel|delete|check-?in\//i);
      expect(Object.keys(item).sort()).toEqual([
        "href",
        "id",
        "keywords",
        "kind",
        "label",
        "roles",
      ]);
    }
  });

  it("id duy nhất", () => {
    expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length);
  });

  it("Nhân viên không thấy mục /admin/* hay 'Khách hàng'", () => {
    const staff = [...catalogFor("STAFF", "page"), ...catalogFor("STAFF", "action")];
    expect(staff.length).toBeGreaterThan(0);
    for (const item of staff) {
      expect(item.href.startsWith("/admin")).toBe(false);
      expect(item.label).not.toBe("Khách hàng");
    }
  });

  it("Quản lý thấy trang quản trị và cả trang nhân viên; Khách / chưa đăng nhập không thấy gì", () => {
    const admin = catalogFor("ADMIN", "page").map((i) => i.href);
    expect(admin).toEqual(expect.arrayContaining(["/admin/pricing", "/admin/customers", "/staff"]));
    expect(catalogFor("CUSTOMER", "page")).toEqual([]);
    expect(catalogFor(null, "action")).toEqual([]);
  });

  it("lọc bỏ dấu: 'bang gia' → Bảng giá; 'dem xanh' không khớp trang nào", () => {
    const pages = catalogFor("ADMIN", "page");
    expect(filterCatalog(pages, "bang gia").map((i) => i.label)).toEqual(["Bảng giá"]);
    expect(filterCatalog(pages, "BẢNG GIÁ").map((i) => i.label)).toEqual(["Bảng giá"]);
    expect(filterCatalog(pages, "dem xanh")).toEqual([]);
  });

  it("khớp từ khoá phụ và nhiều từ; nhãn khớp từ đầu xếp trước", () => {
    const pages = catalogFor("ADMIN", "page");
    expect(filterCatalog(pages, "kanban").map((i) => i.label)).toEqual(["Công việc"]);
    const staffFirst = filterCatalog(pages, "nhan vien").map((i) => i.label);
    expect(staffFirst[0]).toBe("Nhân viên");
  });

  it("ô trống trả hết; có chữ thì tối đa CATALOG_LIMIT dòng", () => {
    const pages = catalogFor("ADMIN", "page");
    expect(filterCatalog(pages, "  ")).toHaveLength(pages.length);
    expect(filterCatalog(pages, "a").length).toBeLessThanOrEqual(CATALOG_LIMIT);
  });
});

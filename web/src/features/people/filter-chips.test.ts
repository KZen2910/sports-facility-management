import { describe, expect, it } from "vitest";
import { customerFilterChips, withoutCustomerFilter, withoutCustomerFilters } from "./filter-chips";
import type { CustomerParams } from "./search-params";

// wave5 2.4: chip bộ lọc của khách hàng.

const base: CustomerParams = { sort: "name_asc", page: 4 };

describe("customerFilterChips", () => {
  it("không lọc thì không chip", () => {
    expect(customerFilterChips(base)).toEqual([]);
  });

  it("ô tìm và trạng thái thành chip", () => {
    const chips = customerFilterChips({ ...base, q: "an", status: "INACTIVE" });
    expect(chips).toEqual([
      { key: "q", label: 'Tìm: "an"' },
      { key: "status", label: "Trạng thái: Ngừng hoạt động" },
    ]);
  });
});

describe("withoutCustomerFilter(s)", () => {
  const full: CustomerParams = { ...base, q: "an", status: "ACTIVE" };

  it("bỏ một bộ lọc, về trang 1, giữ sort", () => {
    expect(withoutCustomerFilter(full, "q")).toEqual({
      sort: "name_asc",
      page: 1,
      status: "ACTIVE",
    });
    expect(withoutCustomerFilter(full, "status")).toEqual({ sort: "name_asc", page: 1, q: "an" });
  });

  it("xoá tất cả giữ sort", () => {
    expect(withoutCustomerFilters(full)).toEqual({ sort: "name_asc", page: 1 });
  });
});

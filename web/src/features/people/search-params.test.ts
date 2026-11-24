import { describe, expect, it } from "vitest";
import {
  customerIdOf,
  customersHref,
  hasCustomerFilters,
  hasStaffFilters,
  parseCustomerParams,
  parseStaffParams,
  readCustomerId,
  staffHref,
  withCustomerFilters,
  withCustomerSort,
  withStaffFilters,
} from "./search-params";

// people TC-130 (bắt buộc): đọc URL mềm cho hai trang, href không ghi giá trị mặc định, đổi lọc / sắp
// về trang 1, mở / đóng chi tiết khách giữ trang.

const staff = (query: string) => parseStaffParams(new URLSearchParams(query));
const customers = (query: string) => parseCustomerParams(new URLSearchParams(query));

describe("TC-130 parseStaffParams", () => {
  it("không có tham số → trang 1", () => {
    expect(staff("")).toEqual({ page: 1 });
  });

  it.each([
    "status=abc",
    "status=active",
    "page=0",
    "page=abc",
    "page=1001",
    "venueId=abc",
    "venueId=0",
    "venueId=2147483648",
    "q=a",
    "q=%20%20",
    "status=ACTIVE&status=INACTIVE",
    "q=an&q=binh",
  ])("%s → bỏ tham số sai, không ném lỗi", (query) => {
    expect(staff(query)).toEqual({ page: 1 });
  });

  it('q trim + gộp khoảng trắng: "  An  " → "An"', () => {
    expect(staff("q=%20%20An%20%20").q).toBe("An");
  });

  it("hợp lệ đủ trường giữ nguyên; tham số sai bên cạnh không làm mất tham số đúng", () => {
    expect(staff("q=an&status=INACTIVE&venueId=2&page=3")).toEqual({
      q: "an",
      status: "INACTIVE",
      venueId: 2,
      page: 3,
    });
    expect(staff("q=an&status=abc&page=0")).toEqual({ q: "an", page: 1 });
  });
});

describe("TC-130 parseCustomerParams", () => {
  it("mặc định sắp mới đăng ký nhất", () => {
    expect(customers("")).toEqual({ sort: "created_desc", page: 1 });
  });

  it.each(["sort=abc", "sort=created_desc&sort=name_asc", "status=abc", "page=0", "q=a"])(
    "%s → bỏ",
    (query) => {
      expect(customers(query)).toEqual({ sort: "created_desc", page: 1 });
    },
  );

  it("đủ trường; customerId đọc riêng", () => {
    const raw = new URLSearchParams(
      "q=khach&status=ACTIVE&sort=upcoming_desc&page=2&customerId=12",
    );
    expect(parseCustomerParams(raw)).toEqual({
      q: "khach",
      status: "ACTIVE",
      sort: "upcoming_desc",
      page: 2,
    });
    expect(readCustomerId(raw)).toBe("12");
    expect(customerIdOf(readCustomerId(raw))).toBe(12);
  });

  it("customerId sai dạng → null (không gọi API)", () => {
    expect(customerIdOf("abc")).toBeNull();
    expect(customerIdOf("0")).toBeNull();
    expect(customerIdOf(null)).toBeNull();
    expect(readCustomerId(new URLSearchParams(""))).toBeNull();
  });
});

describe("TC-130 href", () => {
  it("không ghi giá trị mặc định", () => {
    expect(staffHref({ page: 1 })).toBe("/admin/staff");
    expect(customersHref({ sort: "created_desc", page: 1 })).toBe("/admin/customers");
    expect(customersHref({ sort: "name_asc", page: 2 })).toBe(
      "/admin/customers?sort=name_asc&page=2",
    );
  });

  it("đổi lọc từ page=3 → không có page", () => {
    expect(staffHref(withStaffFilters({ q: "an", status: "INACTIVE", venueId: 2 }))).toBe(
      "/admin/staff?q=an&status=INACTIVE&venueId=2",
    );
    const current = customers("status=ACTIVE&sort=name_asc&page=3");
    expect(customersHref(withCustomerFilters(current, { q: "an" }))).toBe(
      "/admin/customers?q=an&sort=name_asc",
    );
    expect(customersHref(withCustomerSort(current, "upcoming_desc"))).toBe(
      "/admin/customers?status=ACTIVE&sort=upcoming_desc",
    );
  });

  it("mở / đóng chi tiết giữ page=3", () => {
    const current = customers("status=ACTIVE&page=3");
    expect(customersHref(current, 12)).toBe("/admin/customers?status=ACTIVE&page=3&customerId=12");
    expect(customersHref(current, null)).toBe("/admin/customers?status=ACTIVE&page=3");
  });

  it("q có &, +, % mã hoá đúng và đọc lại ra giá trị cũ", () => {
    for (const q of ["An & Bình", "+84 912", "50%_x"]) {
      const href = staffHref({ q, page: 1 });
      expect(parseStaffParams(new URL(href, "http://x").searchParams).q).toBe(q);
      const cHref = customersHref({ q, sort: "created_desc", page: 1 });
      expect(parseCustomerParams(new URL(cHref, "http://x").searchParams).q).toBe(q);
    }
  });

  it("có bộ lọc hay không", () => {
    expect(hasStaffFilters(staff(""))).toBe(false);
    expect(hasStaffFilters(staff("venueId=2"))).toBe(true);
    expect(hasCustomerFilters(customers("sort=name_asc"))).toBe(false);
    expect(hasCustomerFilters(customers("status=INACTIVE"))).toBe(true);
  });
});

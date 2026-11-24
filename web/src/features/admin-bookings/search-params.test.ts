import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  adminBookingsHref,
  bookingIdOf,
  parseAdminBookingsParams,
  readBookingId,
  withFilters,
  withSort,
} from "./search-params";

// admin-bookings TC-100 (bắt buộc, lọc mềm) và TC-101 (href, về trang 1).

const parse = (query: string) => parseAdminBookingsParams(new URLSearchParams(query));

describe("TC-100 parseAdminBookingsParams lọc mềm", () => {
  it("không có tham số → mặc định", () => {
    expect(parse("")).toEqual({ sort: "start_asc", page: 1 });
  });

  it.each([
    ["from=2026-13-01", {}],
    ["from=2026-02-30", {}],
    ["status=abc", {}],
    ["page=0", {}],
    ["page=abc", {}],
    ["page=1001", {}],
    ["status=CONFIRMED&status=PENDING", {}],
    ["sort=abc", {}],
    ["id=abc", {}],
    ["id=0", {}],
    ["id=2147483648", {}],
    ["from=1999-12-31", {}],
    ["to=2100-01-01", {}],
    ["q=a", {}],
    ["q=%20a%20", {}],
    ["q=%20%20", {}],
    ["courtId=5", {}],
    ["venueId=abc&courtId=5", {}],
  ])("%s → bỏ tham số sai", (query, expected) => {
    expect(parse(query)).toEqual({ sort: "start_asc", page: 1, ...expected });
  });

  it("khoảng ngược / > 92 ngày → bỏ cả from, to; giữ tham số đúng khác", () => {
    expect(parse("from=2026-11-29&to=2026-11-23&status=PENDING")).toEqual({
      sort: "start_asc",
      page: 1,
      status: "PENDING",
    });
    // 2026-11-23 → 2027-02-23 là 93 ngày
    expect(parse("from=2026-11-23&to=2027-02-23")).toEqual({ sort: "start_asc", page: 1 });
    expect(parse("from=2026-11-23&to=2027-02-22")).toMatchObject({
      from: "2026-11-23",
      to: "2027-02-22",
    });
  });

  it('q trim + gộp khoảng trắng: "  An  " → "An"; "Nguyễn   Văn" → "Nguyễn Văn"', () => {
    expect(parse("q=%20%20An%20%20").q).toBe("An");
    expect(parse("q=Nguy%E1%BB%85n%20%20%20V%C4%83n").q).toBe("Nguyễn Văn");
    expect(parse(`q=${"a".repeat(101)}`).q).toBeUndefined();
    expect(parse(`q=${"a".repeat(100)}`).q).toHaveLength(100);
  });

  it("chỉ có to → from = to − 6 giống API (Q-QA-02)", () => {
    expect(parse("to=2026-12-07")).toMatchObject({ from: "2026-12-01", to: "2026-12-07" });
    // from tính ra trước 2000-01-01 → không ghi from (API tự lùi được, web không gửi ngày ngoài khoảng)
    expect(parse("to=2000-01-03")).toEqual({ sort: "start_asc", page: 1, to: "2000-01-03" });
  });

  it("hợp lệ đủ trường giữ nguyên; bookingId tách riêng", () => {
    const query =
      "from=2026-11-23&to=2026-11-29&venueId=2&courtId=5&status=CONFIRMED&q=0912&id=123&recurringId=12&sort=start_desc&page=2&bookingId=77";
    expect(parse(query)).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
      venueId: 2,
      courtId: 5,
      status: "CONFIRMED",
      q: "0912",
      id: 123,
      recurringId: 12,
      sort: "start_desc",
      page: 2,
    });
    const raw = new URLSearchParams(query);
    expect(readBookingId(raw)).toBe("77");
    expect(bookingIdOf(readBookingId(raw))).toBe(77);
    expect(bookingIdOf("abc")).toBeNull();
    expect(bookingIdOf(null)).toBeNull();
  });
});

describe("TC-101 adminBookingsHref", () => {
  const base = parse("");

  it("không ghi giá trị mặc định", () => {
    expect(adminBookingsHref(base)).toBe("/admin/bookings");
    expect(adminBookingsHref({ ...base, sort: "start_desc", page: 2 })).toBe(
      "/admin/bookings?sort=start_desc&page=2",
    );
  });

  it("đổi bộ lọc / sắp xếp từ page=3 → không có page", () => {
    const current = parse("status=PENDING&page=3&sort=start_desc");
    expect(adminBookingsHref(withFilters(current, { status: "CONFIRMED" }))).toBe(
      "/admin/bookings?status=CONFIRMED&sort=start_desc",
    );
    expect(adminBookingsHref(withSort(current, "start_asc"))).toBe(
      "/admin/bookings?status=PENDING",
    );
  });

  it("mở / đóng chi tiết giữ page=3, chỉ đổi bookingId", () => {
    const current = parse("status=PENDING&page=3");
    expect(adminBookingsHref(current, 123)).toBe(
      "/admin/bookings?status=PENDING&page=3&bookingId=123",
    );
    expect(adminBookingsHref(current, null)).toBe("/admin/bookings?status=PENDING&page=3");
  });

  it("ký tự đặc biệt trong q: mã hoá đúng, parse lại ra giá trị cũ", () => {
    for (const q of ["An & Bình", "+84 912", "50%_x"]) {
      const href = adminBookingsHref({ ...base, q });
      const parsed = parseAdminBookingsParams(new URL(href, "http://x").searchParams);
      expect(parsed.q).toBe(q);
    }
  });

  it("số bộ lọc đang bật", () => {
    expect(activeFilterCount(base)).toBe(0);
    expect(activeFilterCount(parse("from=2026-11-23&to=2026-11-29&venueId=2&q=An"))).toBe(3);
  });
});

describe("people TC-141 customerId", () => {
  it("12 giữ (bỏ khoảng ngày); abc / 0 bị bỏ; kết hợp recurringId", () => {
    expect(parse("customerId=12&from=2026-11-23&to=2026-11-29")).toEqual({
      sort: "start_asc",
      page: 1,
      customerId: 12,
    });
    expect(parse("customerId=abc")).toEqual({ sort: "start_asc", page: 1 });
    expect(parse("customerId=0")).toEqual({ sort: "start_asc", page: 1 });
    expect(adminBookingsHref(parse("customerId=12&recurringId=5&sort=start_desc"))).toBe(
      "/admin/bookings?recurringId=5&customerId=12&sort=start_desc",
    );
  });
});

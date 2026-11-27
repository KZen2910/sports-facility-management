import { describe, expect, it } from "vitest";
import { bookingFilterChips, withoutBookingFilter, withoutBookingFilters } from "./filter-chips";
import type { AdminBookingsParams } from "./search-params";

// wave5 2.4: chip bộ lọc của đơn đặt sân.

const base: AdminBookingsParams = { sort: "start_asc", page: 3 };

describe("bookingFilterChips", () => {
  it("không lọc thì không có chip", () => {
    expect(bookingFilterChips(base)).toEqual([]);
  });

  it("đủ bộ lọc: mỗi bộ một chip, tên đã biết thay cho #id", () => {
    const chips = bookingFilterChips(
      {
        ...base,
        from: "2026-11-23",
        to: "2026-11-29",
        venueId: 2,
        courtId: 7,
        status: "CONFIRMED",
        q: "an",
        id: 1024,
      },
      { venueName: "CLB Sao Mai", courtName: "Sân 1" },
    );
    expect(chips.map((c) => c.key)).toEqual(["date", "venue", "court", "status", "q", "id"]);
    expect(chips.map((c) => c.label)).toEqual([
      "Ngày: 23/11/2026 – 29/11/2026",
      "Cụm: CLB Sao Mai",
      "Sân: Sân 1",
      "Trạng thái: Đã xác nhận",
      'Khách: "an"',
      "Mã đơn: #001024",
    ]);
  });

  it("chưa biết tên cụm / sân thì #id; chỉ một đầu của khoảng ngày", () => {
    const chips = bookingFilterChips({ ...base, from: "2026-11-23", venueId: 2, courtId: 7 });
    expect(chips.map((c) => c.label)).toEqual(["Từ ngày 23/11/2026", "Cụm: #2", "Sân: #7"]);
    expect(bookingFilterChips({ ...base, to: "2026-11-29" })[0].label).toBe("Đến ngày 29/11/2026");
  });

  it("lọc theo chuỗi / khách không thành chip", () => {
    expect(bookingFilterChips({ ...base, recurringId: 4, customerId: 9 })).toEqual([]);
  });
});

describe("withoutBookingFilter", () => {
  const full: AdminBookingsParams = {
    ...base,
    from: "2026-11-23",
    to: "2026-11-29",
    venueId: 2,
    courtId: 7,
    status: "PENDING",
    q: "an",
    id: 5,
    customerId: 9,
    sort: "start_desc",
  };

  it("bỏ khoảng ngày xoá cả from và to, về trang 1, giữ sort", () => {
    const next = withoutBookingFilter(full, "date");
    expect(next.from).toBeUndefined();
    expect(next.to).toBeUndefined();
    expect(next.page).toBe(1);
    expect(next.sort).toBe("start_desc");
    expect(next.venueId).toBe(2);
  });

  it("bỏ cụm xoá luôn sân; bỏ sân giữ cụm", () => {
    const noVenue = withoutBookingFilter(full, "venue");
    expect(noVenue.venueId).toBeUndefined();
    expect(noVenue.courtId).toBeUndefined();
    const noCourt = withoutBookingFilter(full, "court");
    expect(noCourt.venueId).toBe(2);
    expect(noCourt.courtId).toBeUndefined();
  });

  it.each(["status", "q", "id"] as const)("bỏ %s", (key) => {
    expect(withoutBookingFilter(full, key)[key]).toBeUndefined();
  });

  it("xoá tất cả giữ sort và lọc theo khách / chuỗi", () => {
    expect(withoutBookingFilters({ ...full, recurringId: 4 })).toEqual({
      sort: "start_desc",
      page: 1,
      recurringId: 4,
      customerId: 9,
    });
  });
});

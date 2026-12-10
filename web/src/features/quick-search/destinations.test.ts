import { describe, expect, it } from "vitest";
import { bookingHref, customerHref, seeAllHref, venueHref } from "./destinations";

// ux-power TC-176: đích Enter của từng loại kết quả.

const venue = { id: 2, slug: "sao-mai", name: "CLB Pickleball Sao Mai" };

describe("destinations", () => {
  it("đơn: Quản lý mở danh sách đơn, Nhân viên mở lịch hôm nay của cụm", () => {
    expect(bookingHref("ADMIN", { id: 123, venue })).toBe("/admin/bookings?bookingId=123");
    expect(bookingHref("STAFF", { id: 123, venue })).toBe("/staff?venue=sao-mai&bookingId=123");
  });

  it("khách → /admin/customers?customerId=", () => {
    expect(customerHref({ id: 45 })).toBe("/admin/customers?customerId=45");
  });

  it("cụm: Quản lý mở trang sửa, Nhân viên mở lịch của cụm", () => {
    expect(venueHref("ADMIN", { id: 2, slug: "sao-mai" })).toBe("/admin/venues/2");
    expect(venueHref("STAFF", { id: 2, slug: "sao-mai" })).toBe("/staff?venue=sao-mai");
  });

  it("slug và chuỗi tìm được mã hoá URL", () => {
    expect(venueHref("STAFF", { id: 1, slug: "a&b c" })).toBe("/staff?venue=a%26b%20c");
    expect(seeAllHref("customers", "nguyễn an")).toBe("/admin/customers?q=nguy%E1%BB%85n%20an");
    expect(seeAllHref("staff", "an")).toBe("/admin/staff?q=an");
    expect(seeAllHref("venues", "sao mai")).toBe("/admin/venues?q=sao%20mai");
  });
});

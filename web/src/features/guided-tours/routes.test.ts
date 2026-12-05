import { describe, expect, it } from "vitest";
import { isSafeBookingHref, matchRoute } from "./routes";

describe("matchRoute", () => {
  it("khớp đường dẫn tĩnh, bỏ dấu / cuối", () => {
    expect(matchRoute("/staff", "/staff")).toBe(true);
    expect(matchRoute("/staff", "/staff/")).toBe(true);
    expect(matchRoute("/staff", "/staff/tasks")).toBe(false);
    expect(matchRoute("/admin/pricing", "/admin/pricing")).toBe(true);
  });

  it("/venues/[slug] khớp đúng một đoạn, không khớp /venues và đường dẫn con", () => {
    expect(matchRoute("/venues/[slug]", "/venues/abc")).toBe(true);
    expect(matchRoute("/venues/[slug]", "/venues/abc/")).toBe(true);
    expect(matchRoute("/venues/[slug]", "/venues/abc/x")).toBe(false);
    expect(matchRoute("/venues/[slug]", "/venues")).toBe(false);
    expect(matchRoute("/venues", "/venues/abc")).toBe(false);
  });

  it("pathname rỗng không khớp", () => {
    expect(matchRoute("/venues", null)).toBe(false);
    expect(matchRoute("/venues", undefined)).toBe(false);
  });
});

describe("isSafeBookingHref (BR-02: chỉ đổi URL tới trang đặt sân không ghi dữ liệu)", () => {
  it("nhận đúng dạng /booking/new?courtId=<số>&date=<YYYY-MM-DD>", () => {
    expect(isSafeBookingHref("/booking/new?courtId=12&date=2026-12-12")).toBe(true);
  });

  it.each([
    "//evil.com",
    "javascript:alert(1)",
    "https://evil.com/booking/new?courtId=1&date=2026-12-12",
    "/booking/new?courtId=1&date=2026-12-12&x=1",
    "/booking/new?courtId=1",
    "/booking/new?date=2026-12-12&courtId=1",
    "/booking/new?courtId=abc&date=2026-12-12",
    "/booking/new?courtId=1234567890&date=2026-12-12",
    "/admin/pricing",
    "",
    null,
    undefined,
  ])("từ chối %s", (href) => {
    expect(isSafeBookingHref(href)).toBe(false);
  });
});

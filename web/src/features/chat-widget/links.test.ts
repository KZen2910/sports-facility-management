import { describe, expect, it } from "vitest";
import { ALLOWED_HREFS, isAllowedHref } from "./links";

describe("isAllowedHref (chat-widget TC-090, TC-091)", () => {
  it.each(ALLOWED_HREFS)("cho phép %s", (href) => {
    expect(isAllowedHref(href)).toBe(true);
  });

  it("có đúng 10 đường dẫn", () => {
    expect(ALLOWED_HREFS).toHaveLength(10);
  });

  it.each([
    "//evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "/admin/../x",
    "/admin",
    "/staff",
    "/venues/abc",
    "/venues/",
    "/VENUES",
    "/account/bookings?x=1",
    "",
    "%2e%2e/admin",
  ])("từ chối %j", (href) => {
    expect(isAllowedHref(href)).toBe(false);
  });

  it("từ chối null / undefined / không phải chuỗi", () => {
    expect(isAllowedHref(null)).toBe(false);
    expect(isAllowedHref(undefined)).toBe(false);
    expect(isAllowedHref(5)).toBe(false);
  });
});

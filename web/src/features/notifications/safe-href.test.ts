import { describe, expect, it } from "vitest";
import { isSafeHref } from "./safe-href";

// notification-center TC-1837: chỉ điều hướng tới đường dẫn trong web.
describe("isSafeHref", () => {
  it("nhận đường dẫn tương đối bắt đầu bằng một dấu /", () => {
    expect(isSafeHref("/staff")).toBe(true);
    expect(isSafeHref("/admin/bookings?bookingId=123")).toBe(true);
    expect(isSafeHref("/")).toBe(true);
  });
  it("từ chối //, địa chỉ tuyệt đối, javascript:, rỗng, không phải chuỗi", () => {
    for (const bad of [
      "//evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "",
      "staff",
      "/\\evil.com",
      "/a\nb",
    ]) {
      expect(isSafeHref(bad), bad).toBe(false);
    }
    expect(isSafeHref(undefined)).toBe(false);
    expect(isSafeHref(null)).toBe(false);
    expect(isSafeHref(12)).toBe(false);
  });
});

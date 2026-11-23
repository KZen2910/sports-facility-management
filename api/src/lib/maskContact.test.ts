import { describe, expect, it } from "vitest";
import { maskEmail, maskPhone } from "./maskContact";

// admin-bookings C-1: che liên hệ khách thật với người xem là tài khoản demo
describe("maskEmail", () => {
  it.each([
    ["nguyen.an@gmail.com", "n***@gmail.com"],
    ["a@x.vn", "a***@x.vn"],
    ["la@b@c.com", "l***@c.com"],
    ["khong-co-a-cong", "***"],
    ["@gmail.com", "***"],
  ])("%s → %s", (input, out) => {
    expect(maskEmail(input)).toBe(out);
  });
});

describe("maskPhone", () => {
  it.each([
    ["0901234512", "09******12"],
    ["+84901234512", "+8********12"],
    ["012345", "01**45"],
    ["01234", "*****"],
  ])("%s → %s", (input, out) => {
    expect(maskPhone(input)).toBe(out);
  });
  it("null giữ null", () => {
    expect(maskPhone(null)).toBeNull();
  });
});

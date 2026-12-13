import { describe, expect, it } from "vitest";
import { deviceLabel, isMobileOs } from "./session-label";

describe("deviceLabel (account-tabs FE-8)", () => {
  it.each([
    [{ browser: "Chrome", os: "Windows" }, "Chrome · Windows"],
    [{ browser: "Safari", os: null }, "Safari"],
    [{ browser: null, os: "Android" }, "Android"],
    [{ browser: null, os: null }, "Trình duyệt không xác định"],
    [{ browser: " ", os: "" }, "Trình duyệt không xác định"],
  ])("%j → %s", (device, label) => {
    expect(deviceLabel(device)).toBe(label);
  });

  it("nhận biết hệ điều hành di động", () => {
    expect(isMobileOs("Android")).toBe(true);
    expect(isMobileOs("iOS")).toBe(true);
    expect(isMobileOs("Windows")).toBe(false);
    expect(isMobileOs(null)).toBe(false);
  });
});

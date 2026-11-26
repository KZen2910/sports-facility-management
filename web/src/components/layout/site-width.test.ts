import { describe, expect, it } from "vitest";
import { isWideAreaPath, siteWidthClass } from "./site-width";

describe("isWideAreaPath", () => {
  it("khu riêng dùng khổ rộng", () => {
    for (const path of [
      "/admin",
      "/admin/tasks",
      "/admin/venues/abc",
      "/staff",
      "/staff/tasks",
      "/account",
      "/account/bookings",
    ]) {
      expect(isWideAreaPath(path), path).toBe(true);
    }
  });

  it("trang công khai giữ khổ hẹp", () => {
    for (const path of [
      "/",
      "/venues",
      "/venues/san-abc",
      "/booking/new",
      "/login",
      "/register",
      "/chinh-sach-bao-mat",
      "/administrator",
      "/staffing",
      "",
      null,
      undefined,
    ]) {
      expect(isWideAreaPath(path), String(path)).toBe(false);
    }
  });
});

describe("siteWidthClass", () => {
  it("khu riêng: tối đa 1920px, lề lg:px-8; công khai: max-w-5xl như cũ", () => {
    expect(siteWidthClass("/admin")).toContain("max-w-[1920px]");
    expect(siteWidthClass("/admin")).toContain("lg:px-8");
    expect(siteWidthClass("/admin")).not.toContain("max-w-5xl");
    expect(siteWidthClass("/venues")).toBe("mx-auto w-full max-w-5xl px-4");
  });
});

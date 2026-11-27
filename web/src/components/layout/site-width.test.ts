import { describe, expect, it } from "vitest";
import { PUBLIC_CONTAINER_CLASS, isAdminPath, isWideAreaPath, siteWidthClass } from "./site-width";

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

  it("trang công khai dùng khung công khai", () => {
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
  it("khu riêng: tối đa 1920px, lề lg:px-8; công khai: tối đa 1280px (max-w-7xl)", () => {
    expect(siteWidthClass("/admin")).toContain("max-w-[1920px]");
    expect(siteWidthClass("/admin")).toContain("lg:px-8");
    expect(siteWidthClass("/admin")).not.toContain("max-w-5xl");
    expect(siteWidthClass("/venues")).toBe(PUBLIC_CONTAINER_CLASS);
    expect(PUBLIC_CONTAINER_CLASS).toContain("max-w-7xl");
    expect(PUBLIC_CONTAINER_CLASS).toContain("px-4");
    expect(siteWidthClass("/booking/new")).not.toContain("1920px");
  });
});

describe("isAdminPath (ẩn chân trang khách ở khu quản trị)", () => {
  it("chỉ /admin và /admin/*", () => {
    for (const path of ["/admin", "/admin/tasks", "/admin/venues/abc"]) {
      expect(isAdminPath(path), path).toBe(true);
    }
    for (const path of [
      "/",
      "/staff",
      "/account",
      "/administrator",
      "/venues/admin",
      "",
      null,
      undefined,
    ]) {
      expect(isAdminPath(path), String(path)).toBe(false);
    }
  });
});

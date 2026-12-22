// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountTabs } from "./account-tabs";

// account-tabs FE-3: tab theo vai trò, aria-current, nav có tên, link đúng route.

let pathname = "/account/profile";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

afterEach(cleanup);

const labels = () =>
  within(screen.getByRole("navigation", { name: "Hồ sơ" }))
    .getAllByRole("link")
    .map((a) => a.textContent);

describe("AccountTabs", () => {
  it("Khách hàng: 6 tab, mỗi tab là link tới route riêng", () => {
    render(<AccountTabs role="CUSTOMER" />);
    expect(labels()).toEqual([
      "Thông tin cá nhân",
      "Đổi mật khẩu",
      "Phiên đăng nhập",
      "Thông báo",
      "Kết nối ứng dụng AI",
      "Đơn đặt",
    ]);
    expect(screen.getByRole("link", { name: "Đổi mật khẩu" }).getAttribute("href")).toBe(
      "/account/password",
    );
  });

  it.each(["STAFF", "ADMIN"] as const)("%s không thấy Thông báo, Đơn đặt", (role) => {
    render(<AccountTabs role={role} />);
    expect(labels()).toEqual([
      "Thông tin cá nhân",
      "Đổi mật khẩu",
      "Phiên đăng nhập",
      "Kết nối ứng dụng AI",
    ]);
  });

  it("chỉ tab đang mở có aria-current=page (cả khi có ?tab=past)", () => {
    pathname = "/account/bookings";
    render(<AccountTabs role="CUSTOMER" />);
    const current = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual(["Đơn đặt"]);
    pathname = "/account/profile";
  });

  it("thanh tab cuộn ngang ở mobile, cột dọc từ lg", () => {
    render(<AccountTabs role="CUSTOMER" />);
    const list = screen.getByRole("list");
    expect(list.className).toContain("overflow-x-auto");
    expect(list.className).toContain("lg:flex-col");
  });
});

describe("AccountTabs móc chủ đề (tet-theme TC-1600, TC-1613)", () => {
  it("nav có data-season-frame=profile-tabs; aria-current vẫn đúng một tab", () => {
    render(<AccountTabs role="STAFF" />);
    const nav = screen.getByRole("navigation", { name: "Hồ sơ" });
    expect(nav.getAttribute("data-season-frame")).toBe("profile-tabs");
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });
});

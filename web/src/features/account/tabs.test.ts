import { describe, expect, it } from "vitest";
import { ACCOUNT_TABS, accountTabHref, activeTab, tabsFor } from "./tabs";

describe("tabsFor (account-tabs BR-01)", () => {
  it("Khách hàng thấy đủ 6 tab theo thứ tự", () => {
    expect(tabsFor("CUSTOMER").map((t) => t.slug)).toEqual([
      "profile",
      "password",
      "sessions",
      "notifications",
      "ai",
      "bookings",
    ]);
  });

  it.each(["STAFF", "ADMIN"] as const)("%s không thấy Thông báo và Đơn đặt", (role) => {
    expect(tabsFor(role).map((t) => t.slug)).toEqual(["profile", "password", "sessions", "ai"]);
  });

  it("nhãn tab không chứa chữ vai trò", () => {
    for (const tab of ACCOUNT_TABS) expect(tab.label).not.toMatch(/vai trò/i);
  });
});

describe("activeTab", () => {
  it.each([
    ["/account/profile", "profile"],
    ["/account/password", "password"],
    ["/account/bookings", "bookings"],
    ["/account/bookings?tab=past", "bookings"],
    ["/account/bookings/12", "bookings"],
    ["/account/notifications", "notifications"],
  ])("%s → %s", (path, slug) => {
    expect(activeTab(path)).toBe(slug);
  });

  it.each(["/account", "/account/abc", "/account/profiles", "/admin"])("%s → null", (path) => {
    expect(activeTab(path)).toBeNull();
  });

  it("accountTabHref", () => {
    expect(accountTabHref("ai")).toBe("/account/ai");
  });
});

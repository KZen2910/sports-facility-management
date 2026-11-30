import { describe, expect, it } from "vitest";
import { HIDDEN_PATHS } from "./config";
import { fabBottomOffset, isChatVisible } from "./visibility";

describe("isChatVisible (chat-widget TC-001, TC-002, TC-004)", () => {
  it.each([
    "/",
    "/venues",
    "/venues/nha-thi-dau-binh-minh",
    "/account",
    "/account/bookings",
    "/staff",
    "/staff/tasks",
    "/admin",
    "/admin/tasks",
    "/login",
    "/register",
    "/booking/new",
  ])("hiện ở %s", (path) => {
    expect(isChatVisible(path)).toBe(true);
  });

  it.each(["/staff/scan", "/staff/scan/", "/offline", "/offline/"])("ẩn ở %s", (path) => {
    expect(isChatVisible(path)).toBe(false);
  });

  it("không ẩn đường dẫn chỉ giống tiền tố", () => {
    expect(isChatVisible("/staff/scanner")).toBe(true);
    expect(isChatVisible("/staff/scan/x")).toBe(true);
  });

  it("HIDDEN_PATHS chỉ gồm /staff/scan và /offline", () => {
    expect([...HIDDEN_PATHS]).toEqual(["/staff/scan", "/offline"]);
  });

  it("pathname null / undefined: hiện", () => {
    expect(isChatVisible(null)).toBe(true);
    expect(isChatVisible(undefined)).toBe(true);
  });
});

describe("fabBottomOffset (chat-widget TC-008)", () => {
  it("có BottomNav thì nâng 3.5rem", () => {
    expect(fabBottomOffset("/", null)).toBe(3.5);
    expect(fabBottomOffset("/venues", "CUSTOMER")).toBe(3.5);
    expect(fabBottomOffset("/staff", "STAFF")).toBe(3.5);
  });

  it("BottomNav ẩn thì 0", () => {
    expect(fabBottomOffset("/booking/new", "CUSTOMER")).toBe(0);
    expect(fabBottomOffset("/login", null)).toBe(0);
    expect(fabBottomOffset("/register", null)).toBe(0);
    expect(fabBottomOffset("/admin", null)).toBe(0);
    expect(fabBottomOffset("/", "ADMIN")).toBe(0);
  });

  it("role = null (SSR) giống kết quả của BottomNav", () => {
    expect(fabBottomOffset("/venues", null)).toBe(3.5);
  });
});

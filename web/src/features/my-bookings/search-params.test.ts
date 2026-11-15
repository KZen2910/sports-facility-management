import { describe, expect, it } from "vitest";
import { myBookingsHref, parseMyBookingsParams, tabHref } from "./search-params";

// my-account TC-110 (AC-01.2, Q-QA-03): lọc mềm tham số URL, không ném lỗi.

const parse = (query: string) => parseMyBookingsParams(new URLSearchParams(query));

describe("parseMyBookingsParams", () => {
  it.each([
    ["tab=upcoming", "upcoming"],
    ["tab=past", "past"],
    ["tab=cancelled", "cancelled"],
    ["", "upcoming"],
  ])("tab đúng / thiếu: %s → %s", (query, tab) => {
    expect(parse(query)).toEqual({ tab, page: 1 });
  });

  it.each(["tab=abc", "tab=", "tab=PAST", "tab=past&tab=cancelled"])(
    "tab sai (%s) → upcoming, trang 1",
    (query) => {
      expect(parse(query)).toEqual({ tab: "upcoming", page: 1 });
    },
  );

  it("tab sai bỏ luôn page (Q-QA-03): tab=abc&page=2 → upcoming, trang 1", () => {
    expect(parse("tab=abc&page=2")).toEqual({ tab: "upcoming", page: 1 });
  });

  it("tab thiếu vẫn đọc page", () => {
    expect(parse("page=2")).toEqual({ tab: "upcoming", page: 2 });
  });

  it("page đúng", () => {
    expect(parse("tab=past&page=2")).toEqual({ tab: "past", page: 2 });
    expect(parse("tab=past&page=1000")).toEqual({ tab: "past", page: 1000 });
  });

  it.each(["0", "-1", "1.5", "abc", "", "1e1", " 2", "1001"])("page sai (%s) → 1", (page) => {
    expect(parse(`tab=past&page=${encodeURIComponent(page)}`)).toEqual({ tab: "past", page: 1 });
  });

  it("page lặp (mảng) → 1", () => {
    expect(parse("tab=past&page=2&page=3")).toEqual({ tab: "past", page: 1 });
  });
});

describe("myBookingsHref / tabHref", () => {
  it("tab mặc định, trang 1 → không có tham số", () => {
    expect(myBookingsHref({ tab: "upcoming", page: 1 })).toBe("/account/bookings");
  });

  it("ghi tab và trang", () => {
    expect(myBookingsHref({ tab: "past", page: 2 })).toBe("/account/bookings?tab=past&page=2");
    expect(myBookingsHref({ tab: "upcoming", page: 3 })).toBe("/account/bookings?page=3");
  });

  it("đổi tab → trang 1", () => {
    expect(tabHref("cancelled")).toBe("/account/bookings?tab=cancelled");
    expect(tabHref("upcoming")).toBe("/account/bookings");
  });
});

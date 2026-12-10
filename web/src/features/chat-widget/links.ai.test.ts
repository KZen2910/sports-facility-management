import { describe, expect, it } from "vitest";
import { aiLinkHref, isSafeHref, parseAiLink, resolveAiLinks } from "./links";

const booking = {
  type: "booking",
  courtId: 7,
  date: "2026-12-15",
  start: "18:00",
  duration: 90,
  mode: "recurring",
  weeks: 8,
  label: "Đặt định kỳ",
};

describe("parseAiLink / aiLinkHref (TC-127, design 2.6)", () => {
  it("venue: /venues/[slug]", () => {
    const link = parseAiLink({ type: "venue", slug: "san-abc", label: "Xem sân ABC" });
    expect(link && aiLinkHref(link)).toBe("/venues/san-abc");
  });

  it.each(["../x", "San-ABC", "a", "a".repeat(101), "san abc", "san/abc", "-abc", "", "san--abc"])(
    "venue slug sai mẫu %j bị bỏ",
    (slug) => {
      expect(parseAiLink({ type: "venue", slug, label: "x" })).toBeNull();
    },
  );

  it("booking: /booking/new với đủ tham số và mode=recurring", () => {
    const link = parseAiLink(booking);
    expect(link).not.toBeNull();
    const href = link ? aiLinkHref(link) : "";
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe("/booking/new");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      courtId: "7",
      date: "2026-12-15",
      start: "18:00",
      duration: "90",
      mode: "recurring",
      weeks: "8",
    });
    expect(isSafeHref(href)).toBe(true);
  });

  it.each([
    ["weeks 13", { weeks: 13 }],
    ["weeks 1", { weeks: 1 }],
    ["duration 500", { duration: 500 }],
    ["duration 45", { duration: 45 }],
    ["start 18:15", { start: "18:15" }],
    ["start 24:00", { start: "24:00" }],
    ["ngày không có thật", { date: "2026-02-31" }],
    ["ngày sai dạng", { date: "15/12/2026" }],
    ["courtId 0", { courtId: 0 }],
    ["courtId chuỗi", { courtId: "7" }],
    ["courtId quá lớn", { courtId: 3_000_000_000 }],
    ["mode once", { mode: "once" }],
    ["nhãn rỗng", { label: "  " }],
  ])("booking sai khoảng bị bỏ: %s", (_name, patch) => {
    expect(parseAiLink({ ...booking, ...patch })).toBeNull();
  });

  it("path: chỉ trong allowlist", () => {
    expect(parseAiLink({ type: "path", href: "/chinh-sach-huy-don", label: "Chính sách" })).toEqual(
      { type: "path", href: "/chinh-sach-huy-don", label: "Chính sách" },
    );
    for (const href of [
      "/admin",
      "//evil.com",
      "javascript:alert(1)",
      "https://evil.com",
      "/staff",
    ]) {
      expect(parseAiLink({ type: "path", href, label: "x" }), href).toBeNull();
    }
  });

  it("path: trang nhân viên / quản lý (có trong câu soạn sẵn) vẫn bị loại khỏi link AI", () => {
    for (const href of [
      "/staff/scan",
      "/staff/tasks",
      "/staff/inbox",
      "/admin/pricing",
      "/admin/tasks",
      "/admin",
    ]) {
      expect(parseAiLink({ type: "path", href, label: "x" }), href).toBeNull();
    }
    expect(resolveAiLinks([{ type: "path", href: "/admin/tasks", label: "x" }])).toEqual([]);
  });

  it("kiểu lạ / không phải object → null", () => {
    expect(parseAiLink({ type: "external", href: "https://evil.com", label: "x" })).toBeNull();
    expect(parseAiLink(null)).toBeNull();
    expect(parseAiLink("venue")).toBeNull();
  });

  it("resolveAiLinks: bỏ link sai, tối đa 2, giữ thứ tự", () => {
    const links = resolveAiLinks([
      { type: "venue", slug: "../x", label: "Sai" },
      { type: "venue", slug: "san-a1", label: "A" },
      { type: "path", href: "/admin", label: "Sai" },
      { type: "path", href: "/account/bookings", label: "B" },
      { type: "venue", slug: "san-c3", label: "C" },
    ]);
    expect(links).toEqual([
      { label: "A", href: "/venues/san-a1" },
      { label: "B", href: "/account/bookings" },
    ]);
  });
});

describe("isSafeHref (kiểm lại lúc render)", () => {
  it.each([
    "/venues",
    "/venues/san-abc",
    "/account/bookings",
    "/booking/new?courtId=7&date=2026-12-15&start=18%3A00&duration=90&mode=recurring&weeks=8",
  ])("cho phép %s", (href) => expect(isSafeHref(href)).toBe(true));

  it.each([
    "/venues/../admin",
    "/venues/San-ABC",
    "/venues/a/b",
    "//evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "/admin",
    "/booking/new",
    "/booking/new?courtId=7",
    "/booking/new?courtId=7&date=2026-12-15&start=18:00&duration=500&mode=recurring&weeks=8",
    "/booking/new?courtId=7&date=2026-12-15&start=18:00&duration=90&mode=recurring&weeks=13",
    "/booking/new?courtId=7&date=2026-12-15&start=18:00&duration=90&mode=recurring&weeks=8&x=1",
    "",
  ])("từ chối %j", (href) => expect(isSafeHref(href)).toBe(false));

  it("không phải chuỗi → false", () => {
    expect(isSafeHref(null)).toBe(false);
    expect(isSafeHref(5)).toBe(false);
  });
});

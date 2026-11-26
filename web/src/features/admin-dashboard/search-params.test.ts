import { describe, expect, it } from "vitest";
import {
  dashboardHref,
  parseDashboardParams,
  upcomingAllHref,
  bookingDetailHref,
  OVERDUE_TASKS_HREF,
} from "./search-params";

// admin-dashboard TC-125 (bắt buộc): đọc mềm venueId / range, tham số sai → bỏ + cần replaceState.

const raw = (query: string) => new URLSearchParams(query);

describe("TC-125 venueId", () => {
  it.each([
    ["venueId=2", 2, false],
    ["venueId=abc", null, true],
    ["venueId=0", null, true],
    ["venueId=-1", null, true],
    ["venueId=1.5", null, true],
    ["venueId=2147483648", null, true],
    ["venueId=", null, true],
    ["venueId=1&venueId=2", null, true],
    ["venueId=1e1", null, true],
    ["", null, false],
  ])("%s → %s (cần xoá: %s)", (query, venueId, needsCleanup) => {
    const parsed = parseDashboardParams(raw(query));
    expect(parsed.venueId).toBe(venueId);
    expect(parsed.needsCleanup).toBe(needsCleanup);
  });

  it("2147483647 (MAX_INT) hợp lệ", () => {
    expect(parseDashboardParams(raw("venueId=2147483647")).venueId).toBe(2147483647);
  });
});

describe("TC-125 range", () => {
  it.each([
    ["range=7", 7, true],
    ["range=30", 30, false],
    ["range=15", 7, true],
    ["range=07", 7, true],
    ["range=", 7, true],
    ["range=30&range=30", 7, true],
    ["", 7, false],
  ])("%s → %d (cần xoá: %s)", (query, range, needsCleanup) => {
    const parsed = parseDashboardParams(raw(query));
    expect(parsed.range).toBe(range);
    expect(parsed.needsCleanup).toBe(needsCleanup);
  });

  it("tham số khác không ảnh hưởng", () => {
    expect(parseDashboardParams(raw("venueId=3&range=30&x=1"))).toEqual({
      venueId: 3,
      range: 30,
      needsCleanup: false,
    });
  });
});

describe("đường dẫn", () => {
  it("range=7 mặc định không ghi lên URL", () => {
    expect(dashboardHref({ venueId: null, range: 7 })).toBe("/admin");
    expect(dashboardHref({ venueId: 3, range: 7 })).toBe("/admin?venueId=3");
    expect(dashboardHref({ venueId: 3, range: 30 })).toBe("/admin?venueId=3&range=30");
    expect(dashboardHref({ venueId: null, range: 30 })).toBe("/admin?range=30");
  });

  it("Xem tất cả, chi tiết đơn, việc quá hạn (TL-10)", () => {
    expect(upcomingAllHref("2026-11-26", null)).toBe(
      "/admin/bookings?from=2026-11-26&to=2026-11-26",
    );
    expect(upcomingAllHref("2026-11-26", 3)).toBe(
      "/admin/bookings?from=2026-11-26&to=2026-11-26&venueId=3",
    );
    expect(bookingDetailHref(123)).toBe("/admin/bookings?bookingId=123");
    expect(OVERDUE_TASKS_HREF).toBe("/admin/tasks?due=overdue");
  });
});

import { describe, expect, it } from "vitest";
import {
  analyticsHref,
  analyticsQuery,
  expensesHref,
  parseAnalyticsParams,
  rangeApiQuery,
} from "./search-params";

// admin-analytics TC-1222 (AC-01.1, AC-01.5): đọc mềm tham số URL; mặc định vẫn ghi lên URL
const TODAY = "2026-12-14";
const raw = (query: string) => new URLSearchParams(query);

describe("parseAnalyticsParams (TC-1222)", () => {
  it("không tham số: 30 ngày gần nhất, group day, cần ghi URL (AC-01.1)", () => {
    const p = parseAnalyticsParams(raw(""), TODAY);
    expect(p).toMatchObject({
      from: "2026-11-15",
      to: "2026-12-14",
      group: "day",
      venueId: null,
      sportId: null,
      compare: true,
      needsCleanup: true,
    });
    expect(analyticsQuery(p)).toBe("from=2026-11-15&to=2026-12-14&group=day");
  });

  it("URL chuẩn không cần dọn", () => {
    const p = parseAnalyticsParams(
      raw("from=2026-11-01&to=2026-11-30&group=week&venueId=2&sportId=3&compare=0"),
      TODAY,
    );
    expect(p).toMatchObject({
      group: "week",
      venueId: 2,
      sportId: 3,
      compare: false,
      needsCleanup: false,
    });
  });

  it.each([
    ["from sai định dạng", "from=abc&to=2026-12-14"],
    ["to < from", "from=2026-12-10&to=2026-12-01"],
    ["khoảng 367 ngày", "from=2026-01-01&to=2027-01-02"],
    ["ngoài 2000–2099", "from=1999-12-31&to=2000-01-05"],
    ["thiếu to", "from=2026-12-01"],
  ])("%s → bỏ cả from và to", (_name, query) => {
    const p = parseAnalyticsParams(raw(query), TODAY);
    expect([p.from, p.to]).toEqual(["2026-11-15", "2026-12-14"]);
    expect(p.needsCleanup).toBe(true);
  });

  it("group=day cho 93 ngày và group lạ → autoGroup; tại 92 ngày day hợp lệ", () => {
    const long = parseAnalyticsParams(raw("from=2026-09-12&to=2026-12-14&group=day"), TODAY); // 94 ngày
    expect(long.group).toBe("month");
    const ok = parseAnalyticsParams(raw("from=2026-09-14&to=2026-12-14&group=day"), TODAY); // 92 ngày
    expect(ok.group).toBe("day");
    const odd = parseAnalyticsParams(raw("from=2026-11-01&to=2026-11-30&group=abc"), TODAY);
    expect(odd.group).toBe("day");
    expect(odd.needsCleanup).toBe(true);
  });

  it("venueId sai bỏ; compare chỉ nhận '0'; tham số lặp bỏ", () => {
    const p = parseAnalyticsParams(
      raw("from=2026-11-01&to=2026-11-30&group=day&venueId=abc&compare=1"),
      TODAY,
    );
    expect(p.venueId).toBeNull();
    expect(p.compare).toBe(true);
    expect(p.needsCleanup).toBe(true);
    const dup = parseAnalyticsParams(
      raw("from=2026-11-01&to=2026-11-30&group=day&venueId=1&venueId=2"),
      TODAY,
    );
    expect(dup.venueId).toBeNull();
    expect(dup.needsCleanup).toBe(true);
    expect(parseAnalyticsParams(raw("venueId=0"), TODAY).venueId).toBeNull();
  });
});

describe("href", () => {
  it("analyticsHref / rangeApiQuery / expensesHref", () => {
    const params = {
      from: "2026-11-01",
      to: "2026-11-30",
      group: "week" as const,
      venueId: 2,
      sportId: null,
      compare: false,
    };
    expect(analyticsHref(params)).toBe(
      "/admin/analytics?from=2026-11-01&to=2026-11-30&group=week&venueId=2&compare=0",
    );
    expect(rangeApiQuery(params)).toBe("from=2026-11-01&to=2026-11-30&venueId=2");
    expect(expensesHref("2026-11", 4)).toBe("/admin/analytics/expenses?month=2026-11&venueId=4");
    expect(expensesHref("2026-11", null)).toBe("/admin/analytics/expenses?month=2026-11");
  });
});

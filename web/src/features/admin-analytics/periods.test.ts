import { describe, expect, it } from "vitest";
import {
  autoGroup,
  buckets,
  daysBetween,
  matchPeriodKey,
  monthEndOf,
  previousPeriod,
  quickPeriod,
  weekdayCounts,
  weekStartOf,
} from "./periods";

// admin-analytics TC-1108..1115 phía web (cùng bộ ví dụ với test của API) và TC-1219, TC-1220 (kỳ nhanh)
const TODAY = "2026-12-14"; // Thứ Hai

describe("autoGroup, buckets (TC-1108..1111)", () => {
  it("autoGroup theo BR-05", () => {
    expect([1, 31, 32, 92, 93, 366].map(autoGroup)).toEqual([
      "day",
      "day",
      "week",
      "week",
      "month",
      "month",
    ]);
  });

  it("tuần 01/12–31/12 có đúng 5 điểm như AC-02.1", () => {
    const b = buckets("2026-12-01", "2026-12-31", "week");
    expect(b.map((p) => [p.key, p.from, p.to, p.partial])).toEqual([
      ["2026-11-30", "2026-12-01", "2026-12-06", true],
      ["2026-12-07", "2026-12-07", "2026-12-13", false],
      ["2026-12-14", "2026-12-14", "2026-12-20", false],
      ["2026-12-21", "2026-12-21", "2026-12-27", false],
      ["2026-12-28", "2026-12-28", "2026-12-31", true],
    ]);
  });

  it("tháng 15/11–14/12: 2 điểm một phần; ngày: số điểm = số ngày", () => {
    const m = buckets("2026-11-15", "2026-12-14", "month");
    expect(m.map((p) => [p.key, p.from, p.to, p.partial])).toEqual([
      ["2026-11-01", "2026-11-15", "2026-11-30", true],
      ["2026-12-01", "2026-12-01", "2026-12-14", true],
    ]);
    expect(buckets("2026-12-01", "2026-12-01", "day")).toHaveLength(1);
    expect(buckets("2026-09-01", "2026-11-30", "day")).toHaveLength(91);
  });

  it("biên: tuần vắt năm, tháng 2 năm nhuận, 366 ngày không hở không chồng", () => {
    const w = buckets("2026-12-28", "2027-01-03", "week");
    expect(w).toHaveLength(1);
    expect(w[0].key).toBe("2026-12-28");
    expect(monthEndOf("2028-02-10")).toBe("2028-02-29");
    for (const group of ["week", "month"] as const) {
      const b = buckets("2028-01-01", "2028-12-31", group);
      expect(group === "week" ? b.length <= 53 : b.length <= 13).toBe(true);
      for (let i = 1; i < b.length; i += 1) {
        expect(daysBetween(b[i - 1].to, b[i].from)).toBe(2);
      }
    }
  });
});

describe("previousPeriod (TC-1112..1114)", () => {
  it("30 ngày gần nhất → 30 ngày liền trước", () => {
    expect(previousPeriod("2026-11-15", "2026-12-14")).toEqual({
      from: "2026-10-16",
      to: "2026-11-14",
    });
  });
  it("trọn tháng 28/29/30/31 ngày → trọn tháng trước; trọn năm → năm trước; tuỳ chọn 01/11–30/11 cũng thế", () => {
    expect(previousPeriod("2027-03-01", "2027-03-31")).toEqual({
      from: "2027-02-01",
      to: "2027-02-28",
    });
    expect(previousPeriod("2028-03-01", "2028-03-31")).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
    expect(previousPeriod("2026-05-01", "2026-05-31")).toEqual({
      from: "2026-04-01",
      to: "2026-04-30",
    });
    expect(previousPeriod("2026-12-01", "2026-12-31")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(previousPeriod("2026-01-01", "2026-12-31")).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
    expect(previousPeriod("2026-11-01", "2026-11-30")).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    });
  });
  it("kỳ trước trước 2000 → null", () => {
    expect(previousPeriod("2000-01-01", "2000-01-30")).toBeNull();
    expect(previousPeriod("2000-01-01", "2000-01-31")).toBeNull();
    expect(previousPeriod("2000-01-01", "2000-12-31")).toBeNull();
    expect(previousPeriod("2000-01-05", "2000-01-31")).toBeNull();
    expect(previousPeriod("2000-02-01", "2000-02-29")).toEqual({
      from: "2000-01-01",
      to: "2000-01-31",
    });
  });
});

describe("weekdayCounts, weekStartOf", () => {
  it("mỗi thứ 1 ngày trong tuần; tháng 12/2026 có Ba, Tư, Năm 5 ngày", () => {
    const week = weekdayCounts("2026-12-14", "2026-12-20");
    expect([...week.values()]).toEqual([1, 1, 1, 1, 1, 1, 1]);
    const month = weekdayCounts("2026-12-01", "2026-12-31");
    expect([month.get(2), month.get(3), month.get(4), month.get(1)]).toEqual([5, 5, 5, 4]);
    expect(weekStartOf("2026-12-20")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21");
  });
});

describe("kỳ nhanh (TC-1219, TC-1220)", () => {
  it("'bây giờ' = Thứ Hai 14/12/2026", () => {
    expect(quickPeriod("last7", TODAY)).toEqual({ from: "2026-12-08", to: "2026-12-14" });
    expect(quickPeriod("last30", TODAY)).toEqual({ from: "2026-11-15", to: "2026-12-14" });
    expect(quickPeriod("thisWeek", TODAY)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(quickPeriod("lastWeek", TODAY)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(quickPeriod("thisMonth", TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(quickPeriod("lastMonth", TODAY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(quickPeriod("thisYear", TODAY)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });
  it("Chủ nhật 20/12 vẫn tuần cũ, Thứ Hai 21/12 sang tuần mới", () => {
    expect(quickPeriod("thisWeek", "2026-12-20").from).toBe("2026-12-14");
    expect(quickPeriod("thisWeek", "2026-12-21").from).toBe("2026-12-21");
  });
  it("matchPeriodKey nhận kỳ nhanh, còn lại là custom", () => {
    expect(matchPeriodKey("2026-11-15", "2026-12-14", TODAY)).toBe("last30");
    expect(matchPeriodKey("2026-11-01", "2026-11-30", TODAY)).toBe("lastMonth");
    expect(matchPeriodKey("2026-11-02", "2026-11-30", TODAY)).toBe("custom");
  });
});

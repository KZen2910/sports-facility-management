import { describe, expect, it } from "vitest";
import {
  autoGroup,
  daysBetween,
  matchPeriodKey,
  monthEndOf,
  quickPeriod,
  weekStartOf,
} from "./periods";

// admin-analytics TC-1108..1115 phía web (cùng bộ ví dụ với test của API) và TC-1219, TC-1220 (kỳ nhanh)
const TODAY = "2026-12-14"; // Thứ Hai

describe("autoGroup, ngày / tuần / tháng (TC-1108)", () => {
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

  it("daysBetween tính cả hai đầu; monthEndOf năm nhuận; weekStartOf về Thứ Hai", () => {
    expect(daysBetween("2026-11-23", "2027-02-22")).toBe(92);
    expect(daysBetween("2026-12-14", "2026-12-14")).toBe(1);
    expect(monthEndOf("2028-02-10")).toBe("2028-02-29");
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

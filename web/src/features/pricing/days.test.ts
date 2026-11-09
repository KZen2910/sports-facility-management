import { describe, expect, it } from "vitest";
import {
  DAY_ORDER,
  WEEKDAYS,
  WEEKEND,
  dayLabel,
  dayShortLabel,
  isDayOfWeek,
  joinDayLabels,
  sortDays,
} from "./days";

// TC-115 (design 4, BR-02): Thứ 2 → Chủ nhật, nhãn đầy đủ và nhãn tắt.
describe("ngày trong tuần", () => {
  it("thứ tự hiển thị Thứ 2 → Chủ nhật", () => {
    expect(DAY_ORDER).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(DAY_ORDER.map(dayLabel)).toEqual([
      "Thứ 2",
      "Thứ 3",
      "Thứ 4",
      "Thứ 5",
      "Thứ 6",
      "Thứ 7",
      "Chủ nhật",
    ]);
    expect(DAY_ORDER.map(dayShortLabel)).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
  });

  it("chọn nhanh ngày thường và cuối tuần (Q4)", () => {
    expect(WEEKDAYS).toEqual([1, 2, 3, 4, 5]);
    expect(WEEKEND).toEqual([6, 0]);
  });

  it("sắp và ghép nhãn theo thứ tự hiển thị", () => {
    expect(sortDays([0, 3, 2, 3])).toEqual([2, 3, 0]);
    expect(joinDayLabels([3, 2])).toBe("Thứ 3, Thứ 4");
    expect(joinDayLabels([0, 6])).toBe("Thứ 7, Chủ nhật");
  });

  it("kiểm tra giá trị ngày", () => {
    expect([0, 6].every(isDayOfWeek)).toBe(true);
    expect([7, -1, 1.5, Number.NaN].some(isDayOfWeek)).toBe(false);
  });
});

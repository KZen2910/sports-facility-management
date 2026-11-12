import { describe, expect, it } from "vitest";
import { priceGroupLabel } from "./price-groups";

// TC-115 (Q-QA-05)

describe("priceGroupLabel", () => {
  it.each([
    [[1, 2, 3, 4, 5], "Thứ 2 – Thứ 6"],
    [[6, 0], "Thứ 7, Chủ nhật"],
    [[1, 3, 5], "Thứ 2, Thứ 4, Thứ 6"],
    [[1, 2, 3, 5], "Thứ 2 – Thứ 4, Thứ 6"],
    [[1, 2, 3, 4, 5, 6, 0], "Cả tuần"],
    [[3], "Thứ 4"],
    [[1, 2, 5, 6], "Thứ 2, Thứ 3, Thứ 6, Thứ 7"],
    [[0, 1], "Thứ 2, Chủ nhật"],
    [[4, 5, 6, 0], "Thứ 5 – Chủ nhật"],
  ])("%j → %s", (days, label) => {
    expect(priceGroupLabel(days)).toBe(label);
  });

  it("thứ tự đầu vào không ảnh hưởng, bỏ giá trị lạ", () => {
    expect(priceGroupLabel([5, 4, 3, 2, 1, 9])).toBe("Thứ 2 – Thứ 6");
  });
});

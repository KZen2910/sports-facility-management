import { describe, expect, it } from "vitest";
import { assertFullCoverage, priceRulesFor, withPriceGap } from "./seedPrices";

// TC-110 (Q13, BE-10): bảng giá seed theo giờ mở cửa từng cụm, phủ kín, không chồng.

const P = { normal: 100_000, peak: 150_000, weekend: 180_000 };

const view = (rules: ReturnType<typeof priceRulesFor>, day: number) =>
  rules
    .filter((r) => r.dayOfWeek === day)
    .map((r) => [r.startTime, r.endTime, String(r.pricePerHour)]);

describe("priceRulesFor", () => {
  it.each([
    ["06:00", "23:00"],
    ["05:30", "24:00"],
    ["06:00", "17:00"],
    ["08:00", "12:00"],
    ["17:00", "23:00"],
  ])("giờ %s–%s: mọi ngày phủ kín, không chồng", (open, close) => {
    const rules = priceRulesFor(1, P, open, close);
    expect(() => assertFullCoverage("test", rules, open, close)).not.toThrow();
    expect(rules.every((r) => r.courtId === 1)).toBe(true);
  });

  it("đóng sau 17:00: ngày thường tách tại 17:00; T7, CN một khung", () => {
    const rules = priceRulesFor(1, P, "05:30", "24:00");
    expect(view(rules, 1)).toEqual([
      ["05:30", "17:00", "100000"],
      ["17:00", "24:00", "150000"],
    ]);
    expect(view(rules, 6)).toEqual([["05:30", "24:00", "180000"]]);
    expect(view(rules, 0)).toEqual([["05:30", "24:00", "180000"]]);
  });

  it("đóng ≤ 17:00: ngày thường một khung giá thường", () => {
    expect(view(priceRulesFor(1, P, "06:00", "17:00"), 3)).toEqual([["06:00", "17:00", "100000"]]);
    expect(view(priceRulesFor(1, P, "08:00", "12:00"), 3)).toEqual([["08:00", "12:00", "100000"]]);
  });

  it("assertFullCoverage ném lỗi khi thiếu giá hoặc chồng nhau", () => {
    const rules = priceRulesFor(1, P, "06:00", "23:00");
    expect(() => assertFullCoverage("Sân X", rules, "05:30", "24:00")).toThrow(/chưa có giá/);
    const overlap = [...rules, { dayOfWeek: 2, startTime: "16:00", endTime: "18:00" }];
    expect(() => assertFullCoverage("Sân X", overlap, "06:00", "23:00")).toThrow(/chồng nhau/);
  });
});

describe("withPriceGap", () => {
  it("bỏ 11:00–13:00 khỏi mọi ngày, tách khung chứa khoảng hở", () => {
    const rules = withPriceGap(priceRulesFor(1, P, "05:00", "22:00"), "11:00", "13:00");
    expect(view(rules, 1)).toEqual([
      ["05:00", "11:00", "100000"],
      ["13:00", "17:00", "100000"],
      ["17:00", "22:00", "150000"],
    ]);
    expect(view(rules, 0)).toEqual([
      ["05:00", "11:00", "180000"],
      ["13:00", "22:00", "180000"],
    ]);
    expect(() => assertFullCoverage("Sân X", rules, "05:00", "22:00")).toThrow(/chưa có giá/);
  });
});

import { describe, expect, it } from "vitest";
import {
  SEASONAL_THEME_CATALOG,
  SEASON_MAX_DAYS,
  isLunarTheme,
  isValidMonthDay,
  seasonLength,
} from "./seasonal-themes.catalog";

describe("seasonal-themes catalog", () => {
  it("TC-300: isValidMonthDay theo năm thường", () => {
    const valid: [number, number][] = [
      [12, 31],
      [2, 28],
      [1, 1],
    ];
    const invalid: [number, number][] = [
      [2, 31],
      [2, 29],
      [2, 30],
      [12, 0],
      [1, 0],
      [13, 1],
      [4, 31],
      [1.5, 1],
    ];
    for (const [m, d] of valid) expect(isValidMonthDay(m, d), `${d}/${m}`).toBe(true);
    for (const [m, d] of invalid) expect(isValidMonthDay(m, d), `${d}/${m}`).toBe(false);
  });

  it("TC-300: seasonLength tính cả hai đầu, vắt năm = 365 - s + e + 1", () => {
    const len = (a: [number, number], b: [number, number]) =>
      seasonLength({ month: a[0], day: a[1] }, { month: b[0], day: b[1] });
    expect(len([12, 15], [1, 6])).toBe(23);
    expect(len([12, 1], [1, 31])).toBe(62);
    expect(len([12, 1], [2, 1])).toBe(63);
    expect(len([1, 1], [1, 1])).toBe(1);
    expect(len([12, 1], [11, 30])).toBe(365);
    expect(SEASON_MAX_DAYS).toBe(62);
  });

  it("TC-1504: tet âm lịch priority 0, không có ngày; Noel priority 1", () => {
    const tet = SEASONAL_THEME_CATALOG.find((t) => t.id === "tet");
    expect(tet).toEqual({
      id: "tet",
      name: "Tết",
      priority: 0,
      calendar: "LUNAR",
      defaults: { mode: "AUTO", scope: "TOGGLE" },
    });
    expect(tet?.defaults).not.toHaveProperty("start");
    expect(isLunarTheme(tet)).toBe(true);
    expect(isLunarTheme(SEASONAL_THEME_CATALOG.find((t) => t.id === "noel"))).toBe(false);
  });

  it("TC-293: Noel mặc định 01/12 → 06/01, AUTO, TOGGLE, ưu tiên 1; mặc định hợp lệ", () => {
    const noel = SEASONAL_THEME_CATALOG.find((t) => t.id === "noel");
    expect(noel).toEqual({
      id: "noel",
      name: "Noel",
      priority: 1,
      defaults: {
        start: { month: 12, day: 1 },
        end: { month: 1, day: 6 },
        mode: "AUTO",
        scope: "TOGGLE",
      },
    });
    for (const t of SEASONAL_THEME_CATALOG) {
      if (t.calendar === "LUNAR") continue;
      expect(t.id).toMatch(/^[a-z-]{1,32}$/);
      expect(isValidMonthDay(t.defaults.start.month, t.defaults.start.day)).toBe(true);
      expect(isValidMonthDay(t.defaults.end.month, t.defaults.end.day)).toBe(true);
      expect(seasonLength(t.defaults.start, t.defaults.end)).toBeLessThanOrEqual(SEASON_MAX_DAYS);
    }
  });
});

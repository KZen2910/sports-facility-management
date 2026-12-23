import { describe, expect, it } from "vitest";
import { MONTHS, buildLanes, segmentBox, segmentsOf, statusChipOf, todayPercent } from "./calendar";
import type { AdminSeasonalTheme } from "./schema";

// Dải "Lịch mùa" và chip trạng thái (thiết kế lại /admin/settings 2026-12): phần tính thuần, không DOM.

const base = {
  version: 0,
  updatedAt: null,
  updatedBy: null,
} as const;
const noel = (over: Partial<AdminSeasonalTheme> = {}): AdminSeasonalTheme =>
  ({
    ...base,
    id: "noel",
    name: "Noel",
    priority: 1,
    mode: "AUTO",
    scope: "TOGGLE",
    start: { month: 12, day: 1 },
    end: { month: 1, day: 6 },
    defaults: {
      id: "noel",
      priority: 1,
      mode: "AUTO",
      scope: "TOGGLE",
      start: { month: 12, day: 1 },
      end: { month: 1, day: 6 },
    },
    ...over,
  }) as AdminSeasonalTheme;
const tet = (over: Partial<AdminSeasonalTheme> = {}): AdminSeasonalTheme =>
  ({
    ...base,
    id: "tet",
    name: "Tết",
    priority: 0,
    mode: "AUTO",
    scope: "TOGGLE",
    calendar: "LUNAR",
    defaults: { id: "tet", priority: 0, mode: "AUTO", scope: "TOGGLE", calendar: "LUNAR" },
    ...over,
  }) as AdminSeasonalTheme;

const DEC_23 = new Date("2026-12-23T03:00:00Z");
const MAR_15 = new Date("2027-03-15T03:00:00Z");

describe("segmentsOf / segmentBox", () => {
  it("khoảng vắt năm tách thành 2 đoạn", () => {
    expect(segmentsOf({ start: { month: 12, day: 1 }, end: { month: 1, day: 6 } })).toEqual([
      { from: 1, to: 6 },
      { from: 335, to: 365 },
    ]);
  });
  it("12 tháng phủ kín năm, không chồng nhau", () => {
    const total = MONTHS.reduce((sum, m) => sum + m.width, 0);
    expect(total).toBeCloseTo(100, 6);
    expect(MONTHS[0].left).toBe(0);
    expect(segmentBox({ from: 1, to: 365 })).toEqual({ left: 0, width: 100 });
  });
  it("vạch hôm nay nằm giữa ngày (giờ VN)", () => {
    expect(todayPercent(new Date("2026-12-31T20:00:00Z"))).toBeCloseTo((0.5 / 365) * 100, 6);
  });
});

describe("buildLanes", () => {
  it("Noel Tự động: 2 đoạn; Luôn bật: cả năm; Tắt vẫn có đoạn (vẽ nhạt)", () => {
    const [auto] = buildLanes([noel()], DEC_23);
    expect(auto.segments).toHaveLength(2);
    expect(auto.rangeText).toBe("01/12 → 06/01");
    const [on] = buildLanes([noel({ mode: "ON" })], DEC_23);
    expect(on.segments).toEqual([{ from: 1, to: 365 }]);
    expect(on.rangeText).toBe("Cả năm, luôn bật");
    const [off] = buildLanes([noel({ mode: "OFF" })], DEC_23);
    expect(off.segments).toHaveLength(2);
    expect(off.rangeText).toBe("01/12 → 06/01, đang tắt");
  });
  it("Tết lấy khoảng âm lịch sắp tới và ghi khoảng trùng với Noel", () => {
    const lanes = buildLanes([noel({ end: { month: 1, day: 31 } }), tet()], DEC_23);
    expect(lanes[1].rangeText).toBe("30/01 → 12/02");
    expect(lanes[0].overlaps[0]).toMatchObject({ withName: "Tết" });
    expect(lanes[1].overlaps[0]).toMatchObject({ withName: "Noel" });
  });
  it("không trùng thì không có khoảng trùng", () => {
    const lanes = buildLanes([noel(), tet()], DEC_23);
    expect(lanes.every((lane) => lane.overlaps.length === 0)).toBe(true);
  });
});

describe("statusChipOf", () => {
  it("đang hiện / bắt đầu dd/MM / đã tắt", () => {
    expect(statusChipOf(noel(), [noel(), tet()], DEC_23)).toEqual({
      label: "Đang hiện",
      tone: "live",
    });
    expect(statusChipOf(tet(), [noel(), tet()], DEC_23)).toEqual({
      label: "Bắt đầu 30/01",
      tone: "soon",
    });
    expect(statusChipOf(noel(), [noel(), tet()], MAR_15)).toEqual({
      label: "Bắt đầu 01/12",
      tone: "soon",
    });
    expect(statusChipOf(noel({ mode: "OFF" }), [noel({ mode: "OFF" })], DEC_23).label).toBe(
      "Đã tắt",
    );
  });
  it("cùng đủ điều kiện nhưng thua ưu tiên thì ghi nhường chủ đề thắng", () => {
    const themes = [noel({ mode: "ON" }), tet({ mode: "ON" })];
    // ON cùng ON: priority nhỏ (Tết, 0) thắng
    expect(statusChipOf(themes[0], themes, DEC_23)).toEqual({ label: "Nhường Tết", tone: "yield" });
    expect(statusChipOf(themes[1], themes, DEC_23).label).toBe("Đang hiện");
  });
});

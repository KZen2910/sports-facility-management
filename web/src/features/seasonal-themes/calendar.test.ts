import { describe, expect, it } from "vitest";
import { MONTHS, buildLanes, segmentBox, segmentsOf, statusChipOf, todayPercent } from "./calendar";
import type { MonthDay, SeasonMode } from "@/lib/seasonal-theme";
import type { AdminSeasonalTheme } from "./schema";

// Dải "Lịch mùa" và chip trạng thái (thiết kế lại /admin/settings 2026-12): phần tính thuần, không DOM.

const meta = { version: 0, updatedAt: null, updatedBy: null } as const;
const NOEL = {
  ...meta,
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
} satisfies AdminSeasonalTheme;
const TET = {
  ...meta,
  id: "tet",
  name: "Tết",
  priority: 0,
  mode: "AUTO",
  scope: "TOGGLE",
  calendar: "LUNAR",
  defaults: { id: "tet", priority: 0, mode: "AUTO", scope: "TOGGLE", calendar: "LUNAR" },
} satisfies AdminSeasonalTheme;
const noel = (over: { mode?: SeasonMode; end?: MonthDay } = {}): AdminSeasonalTheme => ({
  ...NOEL,
  ...over,
});
const tet = (over: { mode?: SeasonMode } = {}): AdminSeasonalTheme => ({ ...TET, ...over });

const DEC_23 = new Date("2026-12-23T03:00:00Z");
const JAN_3 = new Date("2027-01-03T03:00:00Z");
const TET_DAY = new Date("2027-02-05T03:00:00Z");
const EXHAUSTED = new Date("2036-02-10T03:00:00Z");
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

describe("tình huống biên (TC-1600..1603)", () => {
  it("TC-1600: hết bảng ngày Tết: chip cảnh báo, làn Tết rỗng", () => {
    expect(statusChipOf(tet(), [tet()], EXHAUSTED)).toEqual({
      label: "Hết bảng ngày Tết",
      tone: "warn",
    });
    const [lane] = buildLanes([tet()], EXHAUSTED);
    expect(lane.segments).toEqual([]);
    expect(lane.rangeText).toBe("Chưa có ngày Tết");
  });
  it("TC-1601: trong Tết (05/02/2027) Tết đang hiện, Noel kéo dài tới 31/01 không còn trong khoảng", () => {
    const themes = [noel({ end: { month: 2, day: 10 } }), tet()];
    expect(statusChipOf(themes[1], themes, TET_DAY)).toEqual({ label: "Đang hiện", tone: "live" });
    expect(statusChipOf(themes[0], themes, TET_DAY)).toEqual({
      label: "Nhường Tết",
      tone: "yield",
    });
  });
  it("TC-1602: Noel ngày 03/01 vẫn đang hiện, vạch hôm nay trong đoạn 1–6/01", () => {
    expect(statusChipOf(noel(), [noel()], JAN_3).tone).toBe("live");
    const [lane] = buildLanes([noel()], JAN_3);
    const { left, width } = segmentBox(lane.segments[0]);
    expect(todayPercent(JAN_3)).toBeGreaterThan(left);
    expect(todayPercent(JAN_3)).toBeLessThan(left + width);
  });
  it("TC-1603: hai chủ đề cùng Luôn bật trùng cả năm", () => {
    const themes = [noel({ mode: "ON" }), tet({ mode: "ON" })];
    const lanes = buildLanes(themes, DEC_23);
    for (const lane of lanes) {
      expect(lane.segments).toEqual([{ from: 1, to: 365 }]);
      expect(lane.overlaps[0].segments.reduce((n, g) => n + g.to - g.from + 1, 0)).toBe(365);
    }
  });
});

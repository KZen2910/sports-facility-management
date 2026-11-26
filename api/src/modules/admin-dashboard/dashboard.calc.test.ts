import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { REVENUE_STATUSES } from "../../lib/bookingStatus";
import {
  type OccupancyVenue,
  buildOccupancy,
  capacityByHour,
  comparePeriods,
  hourAxis,
} from "./dashboard.calc";

const D = (v: number | string) => new Prisma.Decimal(v);

describe("admin-dashboard TC-003: REVENUE_STATUSES", () => {
  it("chỉ CONFIRMED, CHECKED_IN (không PENDING, CANCELLED)", () => {
    expect([...REVENUE_STATUSES].sort()).toEqual(
      [BookingStatus.CHECKED_IN, BookingStatus.CONFIRMED].sort(),
    );
  });
});

describe("admin-dashboard TC-012: comparePeriods (ROUND_HALF_UP xa 0, hướng theo số chính xác)", () => {
  it.each<[string, string, string, number | null]>([
    ["200000", "209000", "up", 5], // +4,5
    ["200000", "191000", "down", -5], // −4,5
    ["1000000", "1003000", "up", 0], // +0,3 → web "▲ dưới 1%"
    ["1000000", "996000", "down", 0], // −0,4 → "▼ dưới 1%"
    ["1000000", "995000", "down", -1], // −0,5
    ["500000", "500000", "same", 0],
    ["0", "0", "same", null],
    ["0", "100000", "up", null],
    ["500000", "0", "down", -100],
    ["3", "4", "up", 33],
    ["1", "999999999999", "up", 99999999999800],
    ["600000", "750000", "up", 25],
    ["2000000", "1900000", "down", -5],
    ["50000", "12000000", "up", 23900],
  ])("%s → %s: %s %s", (prev, cur, direction, changePercent) => {
    const r = comparePeriods(D(cur), D(prev));
    expect(r).toEqual({ direction, changePercent });
    // Không -0 (JSON vẫn là 0 nhưng Object.is phân biệt)
    if (changePercent === 0) expect(Object.is(r.changePercent, 0)).toBe(true);
  });

  it("số nguyên chính xác, không dạng mũ khi đưa vào JSON", () => {
    const r = comparePeriods(D("999999999999"), D("1"));
    expect(JSON.stringify(r)).toBe('{"direction":"up","changePercent":99999999999800}');
  });
});

const v = (openTime: string, closeTime: string, activeCourts: number): OccupancyVenue => ({
  openTime,
  closeTime,
  activeCourts,
});

describe("admin-dashboard TC-087: hourAxis, capacityByHour", () => {
  it("06:30–21:30, 2 sân: trục 6..21, khung 6 và 21 chỉ 30 phút / sân", () => {
    const venues = [v("06:30", "21:30", 2)];
    expect(hourAxis(venues)).toEqual(Array.from({ length: 16 }, (_, k) => 6 + k));
    const cap = capacityByHour(venues, 7);
    expect(cap.get(6)).toBe(30 * 2 * 7);
    expect(cap.get(7)).toBe(60 * 2 * 7);
    expect(cap.get(21)).toBe(30 * 2 * 7);
  });

  it("00:00–24:00: đủ 24 khung 0..23", () => {
    const venues = [v("00:00", "24:00", 1)];
    expect(hourAxis(venues)).toEqual(Array.from({ length: 24 }, (_, k) => k));
    const cap = capacityByHour(venues, 1);
    expect(cap.get(0)).toBe(60);
    expect(cap.get(23)).toBe(60);
  });

  it("06:00–12:00 + 14:00–22:00: trục 6..21, khung 12, 13 sức chứa 0", () => {
    const venues = [v("06:00", "12:00", 1), v("14:00", "22:00", 1)];
    expect(hourAxis(venues)).toEqual(Array.from({ length: 16 }, (_, k) => 6 + k));
    const cap = capacityByHour(venues, 7);
    expect(cap.get(11)).toBe(420);
    expect(cap.get(12)).toBe(0);
    expect(cap.get(13)).toBe(0);
    expect(cap.get(14)).toBe(420);
  });

  it("cụm 0 sân hoạt động không mở rộng trục; danh sách rỗng → trục rỗng", () => {
    expect(hourAxis([v("06:00", "22:00", 1), v("00:00", "24:00", 0)])).toEqual(
      Array.from({ length: 16 }, (_, k) => 6 + k),
    );
    expect(hourAxis([])).toEqual([]);
    expect(capacityByHour([], 7).size).toBe(0);
  });

  it("nhiều cụm cùng khung cộng dồn theo số sân", () => {
    const cap = capacityByHour([v("06:00", "22:00", 2), v("06:30", "24:00", 1)], 7);
    expect(cap.get(6)).toBe(60 * 2 * 7 + 30 * 7);
    expect(cap.get(23)).toBe(60 * 7);
  });
});

describe("admin-dashboard TC-088, TC-045, TC-051: buildOccupancy", () => {
  it("kẹp bookedMinutes ≤ cap (100%), cap 0 → null, khung thiếu = 0, sắp tăng dần, đủ khung", () => {
    const axis = [8, 6, 7];
    const capacity = new Map([
      [6, 100],
      [7, 0],
      [8, 200],
    ]);
    const booked = new Map([
      [6, 150],
      [7, 30],
    ]);
    const r = buildOccupancy(axis, capacity, booked);
    expect(r.hours).toEqual([
      { hour: 6, label: "06:00", bookedMinutes: 100, capacityMinutes: 100, rate: 100 },
      { hour: 7, label: "07:00", bookedMinutes: 0, capacityMinutes: 0, rate: null },
      { hour: 8, label: "08:00", bookedMinutes: 0, capacityMinutes: 200, rate: 0 },
    ]);
    // tổng = Σ bookedMinutes đã kẹp: 100 / 300 (khung 7 sức chứa 0 → 0 phút)
    expect(r.total).toEqual({ bookedMinutes: 100, capacityMinutes: 300, rate: 33 });
  });

  it.each([
    [745, 1000, 75], // 74,5 → 75
    [4, 1000, 0], // 0,4 → 0
    [996, 1000, 100], // 99,6 → 100
    [995, 1000, 100], // 99,5 → 100
    [994, 1000, 99],
    [630, 840, 75],
    [0, 840, 0],
  ])("%i / %i → %i%% (nửa lên, không 'dưới 1%%')", (b, c, rate) => {
    const r = buildOccupancy([18], new Map([[18, c]]), new Map([[18, b]]));
    expect(r.hours[0]?.rate).toBe(rate);
  });

  it("trục rỗng → hours rỗng, total rate null", () => {
    expect(buildOccupancy([], new Map(), new Map())).toEqual({
      hours: [],
      total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
    });
  });
});

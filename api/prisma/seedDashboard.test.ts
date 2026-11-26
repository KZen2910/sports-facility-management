import { describe, expect, it } from "vitest";
import { BookingStatus } from "../src/generated/prisma/enums";
import { type PricedSlot, calcPriceFromRules, toSlot } from "../src/modules/pricing/pricing.calc";
import {
  hhmmToMinutes,
  overlaps,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../src/utils/time";
import {
  CHECKED_IN_BEFORE_MINUTES,
  type DashboardSeedCourt,
  type ExistingBooking,
  dashboardSeedRange,
  planDashboardBookings,
  seedOfDate,
  seededRng,
} from "./seedDashboard";
import { priceRulesFor, withPriceGap } from "./seedPrices";

// admin-dashboard TC-115 (design 3.1): planDashboardBookings thuần.

const MIN = 60_000;
const CUSTOMERS = [901, 902, 903];

const court = (
  id: number,
  openTime: string,
  closeTime: string,
  gap?: [string, string],
): DashboardSeedCourt => {
  const full = priceRulesFor(
    id,
    { normal: 100_000, peak: 150_000, weekend: 150_000 },
    openTime,
    closeTime,
  );
  const rules = gap ? withPriceGap(full, gap[0], gap[1]) : full;
  const rulesByDay = new Map<number, PricedSlot[]>();
  for (const r of rules) {
    const slot = {
      ...toSlot({ startTime: r.startTime, endTime: r.endTime }),
      pricePerHour: r.pricePerHour as PricedSlot["pricePerHour"],
    };
    rulesByDay.set(r.dayOfWeek, [...(rulesByDay.get(r.dayOfWeek) ?? []), slot]);
  }
  return { id, openTime, closeTime, rulesByDay };
};

const COURTS = [
  court(1, "06:00", "22:00"),
  court(2, "05:00", "22:00", ["11:00", "13:00"]),
  court(3, "06:00", "24:00"),
  court(4, "06:30", "23:00"),
];

const vn = (date: string, time: string) => new Date(`${date}T${time}:00.000+07:00`);
const NOW = vn("2026-11-26", "10:00");
const EXISTING: ExistingBooking[] = [
  { courtId: 1, startAt: vn("2026-11-26", "18:00"), endAt: vn("2026-11-26", "19:30") },
  { courtId: 1, startAt: vn("2026-11-27", "20:00"), endAt: vn("2026-11-27", "21:00") },
  { courtId: 3, startAt: vn("2026-11-01", "19:00"), endAt: vn("2026-11-01", "20:00") },
];

const plan = (now = NOW, existing = EXISTING) =>
  planDashboardBookings({
    now,
    courts: COURTS,
    customerIds: CUSTOMERS,
    existing,
    rng: seededRng(seedOfDate(vietnamDateString(now))),
  });

const { CANCELLED: X, CHECKED_IN: I, CONFIRMED: C } = BookingStatus;

describe("admin-dashboard TC-115: planDashboardBookings", () => {
  it.each([
    ["2026-11-26 10:00", NOW],
    ["31/01/2027 10:00", vn("2027-01-31", "10:00")],
    ["29/02/2028 15:00", vn("2028-02-29", "15:00")],
    ["01/01/2027 08:00", vn("2027-01-01", "08:00")],
  ])("bất biến dữ liệu (now = %s)", (_label, now) => {
    const rows = plan(now);
    const nowMs = now.getTime();
    const { from, to } = dashboardSeedRange(now);
    const courtOf = new Map(COURTS.map((c) => [c.id, c]));

    // Không chồng giờ trên cùng sân, kể cả với đơn có sẵn
    const all = [...EXISTING, ...rows];
    for (const c of COURTS) {
      const list = all
        .filter((b) => b.courtId === c.id)
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
      for (let k = 1; k < list.length; k++) {
        expect(
          overlaps(list[k - 1]!.startAt, list[k - 1]!.endAt, list[k]!.startAt, list[k]!.endAt),
        ).toBe(false);
      }
    }

    for (const b of rows) {
      const c = courtOf.get(b.courtId)!;
      const minutes = (b.endAt.getTime() - b.startAt.getTime()) / MIN;
      expect([60, 90]).toContain(minutes);
      const start = toVietnamParts(b.startAt).minuteOfDay;
      // Trong giờ mở cửa, không qua nửa đêm
      expect(start).toBeGreaterThanOrEqual(hhmmToMinutes(c.openTime));
      expect(start + minutes).toBeLessThanOrEqual(hhmmToMinutes(c.closeTime));
      expect(vietnamDateString(b.startAt) >= from && vietnamDateString(b.startAt) <= to).toBe(true);
      // Giá bằng hàm báo giá
      const rules = c.rulesByDay.get(toVietnamParts(b.startAt).dayOfWeek) ?? [];
      expect(b.totalPrice.toString()).toBe(
        calcPriceFromRules(rules, start, start + minutes)?.toString(),
      );
      // Thời điểm
      expect(b.createdAt.getTime()).toBeLessThanOrEqual(nowMs);
      expect(b.createdAt.getTime()).toBeLessThanOrEqual(b.startAt.getTime());
      expect(b.cancelledAt !== null).toBe(b.status === X);
      expect(b.cancelledBy !== null).toBe(b.status === X);
      if (b.cancelledAt) {
        expect(b.cancelledAt.getTime()).toBeLessThanOrEqual(nowMs);
        expect(b.cancelledAt.getTime()).toBeGreaterThanOrEqual(b.createdAt.getTime());
      }
      expect(b.checkedInAt !== null).toBe(b.status === I);
      if (b.status === I) {
        expect(b.endAt.getTime()).toBeLessThanOrEqual(nowMs);
        expect(b.checkedInAt!.getTime()).toBe(
          b.startAt.getTime() - CHECKED_IN_BEFORE_MINUTES * MIN,
        );
      }
      if (b.startAt.getTime() > nowMs) expect([C, X]).toContain(b.status);
      expect(CUSTOMERS).toContain(b.userId);
    }

    // Đủ từ ngày 1 tháng trước tới hết tháng này
    const dates = rows.map((b) => vietnamDateString(b.startAt)).sort();
    expect(dates[0]).toBe(from);
    expect(dates[dates.length - 1]).toBe(to);
    // Hôm nay: có đơn chơi, ≥ 3 đơn tạo hôm nay, ≥ 1 đơn huỷ hôm nay
    const today = vietnamDateString(now);
    expect(dates).toContain(today);
    expect(
      rows.filter((b) => vietnamDateString(b.createdAt) === today).length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      rows.filter((b) => b.cancelledAt && vietnamDateString(b.cancelledAt) === today).length,
    ).toBeGreaterThanOrEqual(1);
    // Có đủ trạng thái
    for (const s of [I, C, X]) expect(rows.some((b) => b.status === s)).toBe(true);
  });

  it("dải tháng: 26/11/2026 → 01/10 – 30/11; 01/01/2027 → 01/12/2026 – 31/01/2027; 29/02/2028 → 01/01 – 29/02", () => {
    expect(dashboardSeedRange(NOW)).toEqual({ from: "2026-10-01", to: "2026-11-30" });
    expect(dashboardSeedRange(vn("2027-01-01", "08:00"))).toEqual({
      from: "2026-12-01",
      to: "2027-01-31",
    });
    expect(dashboardSeedRange(vn("2028-02-29", "15:00"))).toEqual({
      from: "2028-01-01",
      to: "2028-02-29",
    });
  });

  it("gọi 2 lần cùng tham số → giống hệt; chỉ 3 chủ đơn; ~2–5 đơn / sân / ngày", () => {
    const a = plan();
    const b = plan();
    expect(a).toEqual(b);
    expect(new Set(a.map((x) => x.userId))).toEqual(new Set(CUSTOMERS));
    const days = 61;
    const perCourtDay = a.length / (COURTS.length * days);
    expect(perCourtDay).toBeGreaterThan(2);
    expect(perCourtDay).toBeLessThan(3.5);
  });

  it("biểu đồ có khung vắng (< 30%) và khung kín (≥ 70%) trên cả 2 tháng", () => {
    const rows = plan().filter((b) => b.status !== X);
    const { from, to } = dashboardSeedRange(NOW);
    const days =
      (vietnamDayStartUtc(to).getTime() - vietnamDayStartUtc(from).getTime()) / (24 * 60 * MIN) + 1;
    const rate = (h: number) => {
      let cap = 0;
      for (const c of COURTS) {
        cap +=
          Math.max(
            0,
            Math.min(hhmmToMinutes(c.closeTime), 60 * (h + 1)) -
              Math.max(hhmmToMinutes(c.openTime), 60 * h),
          ) * days;
      }
      let booked = 0;
      for (const b of rows) {
        const s = toVietnamParts(b.startAt).minuteOfDay;
        const e = s + (b.endAt.getTime() - b.startAt.getTime()) / MIN;
        booked += Math.max(0, Math.min(e, 60 * (h + 1)) - Math.max(s, 60 * h));
      }
      return cap === 0 ? null : Math.round((booked * 100) / cap);
    };
    const rates = Array.from({ length: 24 }, (_, h) => rate(h)).filter(
      (r): r is number => r !== null,
    );
    expect(Math.min(...rates)).toBeLessThan(30);
    expect(Math.max(...rates)).toBeGreaterThanOrEqual(70);
  });
});

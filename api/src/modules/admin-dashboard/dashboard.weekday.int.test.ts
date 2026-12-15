import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { bookingRow, insertBookings, spreadBookings } from "../../../test/exportFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { courtIdsOf, computeOccupancy, courtIdsOfVenue } from "./dashboard.service";
import { bookedMinutesByHour, bookedMinutesByWeekdayHour, dailyRevenue } from "./dashboard.sql";
import { vnDateRange } from "../../utils/time";
import { sportNotFound } from "../../lib/errors";
import { venueNotFound } from "../../lib/errors";

// admin-analytics TC-1169, TC-1173 (phần mở rộng của admin-dashboard: bảng theo thứ, courtIdsOf, lọc môn)

let w: DashboardWorld;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1169: bookedMinutesByWeekdayHour", () => {
  it("Σ phút của 7 thứ theo từng khung giờ = bookedMinutesByHour; dow theo ngày VN", async () => {
    await wipeVenueBookings([w.A.id, w.B.id]);
    const courts = [w.A1.id, w.A2.id, w.B1.id];
    await insertBookings(spreadBookings(w.KA.user.id, courts, "2026-11-01", 30, 4));
    // Thứ Bảy 23:30 VN (16:30 UTC) vẫn là Thứ Bảy, không phải Chủ Nhật
    await insertBookings([
      bookingRow({
        userId: w.KA.user.id,
        courtId: w.B1.id,
        date: "2026-11-28",
        time: "23:30",
        minutes: 30,
      }),
    ]);
    const range = vnDateRange("2026-11-01", "2026-11-30");
    const ids = courts;
    const byHour = await bookedMinutesByHour(range, 6, 24, ids);
    const byDay = await bookedMinutesByWeekdayHour(range, 6, 24, ids);
    const sums = new Map<number, number>();
    for (const r of byDay) {
      sums.set(Number(r.hour), (sums.get(Number(r.hour)) ?? 0) + Number(r.booked_minutes));
    }
    for (const r of byHour) expect(sums.get(Number(r.hour))).toBe(Number(r.booked_minutes));
    const sat23 = byDay.find((r) => Number(r.dow) === 6 && Number(r.hour) === 23);
    expect(Number(sat23?.booked_minutes)).toBeGreaterThanOrEqual(30);
    expect(byDay.some((r) => Number(r.dow) === 0 && Number(r.hour) === 23)).toBe(false);
  });
});

describe("TC-1173: phần mở rộng chỉ thêm, hành vi cũ giữ nguyên", () => {
  it("dailyRevenue có thêm cột minutes cùng điều kiện với tiền", async () => {
    const rows = await dailyRevenue(vnDateRange("2026-11-01", "2026-11-30"), [
      w.A1.id,
      w.A2.id,
      w.B1.id,
    ]);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(Number(r.minutes)).toBeGreaterThanOrEqual(Number(r.count) * 60);
  });
  it("courtIdsOf: chỉ cụm = courtIdsOfVenue; cụm + môn = AND; không lọc = null; 404", async () => {
    expect(await courtIdsOf({})).toBeNull();
    const byVenue = await courtIdsOf({ venueId: w.A.id });
    expect(byVenue?.sort()).toEqual((await courtIdsOfVenue(w.A.id))?.sort());
    expect(byVenue).toEqual(expect.arrayContaining([w.A1.id, w.A2.id, w.A3.id])); // kể cả sân ngừng
    const both = await courtIdsOf({ venueId: w.A.id, sportId: w.sport.id });
    expect(both?.sort()).toEqual(byVenue?.sort());
    expect(await courtIdsOf({ venueId: w.E.id, sportId: w.sport.id })).toEqual([]);
    await expect(courtIdsOf({ venueId: 999_999 })).rejects.toMatchObject({
      code: venueNotFound().code,
    });
    await expect(courtIdsOf({ sportId: 999_999 })).rejects.toMatchObject({
      code: "SPORT_NOT_FOUND",
      status: 404,
    });
    expect(sportNotFound().message).toBe("Không tìm thấy môn");
  });
  it("computeOccupancy có sportId: môn không có sân → hasActiveCourts false", async () => {
    const r = await computeOccupancy({ from: "2026-12-01", to: "2026-12-07", sportId: 999_999 });
    expect(r.hasActiveCourts).toBe(false);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW_A, getAnalytics } from "../../../test/analyticsFixtures";
import { bookingRow, insertBookings } from "../../../test/exportFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  uid,
} from "../../../test/venueFixtures";
import { computeOccupancy } from "../admin-dashboard/dashboard.service";

// admin-analytics TC-1168, TC-1170..TC-1172 (A4 occupancy: bảng nhiệt thứ × khung giờ, BR-07)

type Cell = { hour: number; bookedMinutes: number; capacityMinutes: number; rate: number | null };
type Day = { dayOfWeek: number; dayCount: number; cells: Cell[] };
type Occ = {
  hasActiveCourts: boolean;
  activeCourtCount: number;
  rate: number | null;
  previousRate: number | null;
  diffPoints: number | null;
  hours: number[];
  days: Day[];
};

let w: DashboardWorld;
let ql: string;
let ids: number[];

const occ = async (q: Record<string, unknown>): Promise<Occ> => {
  const res = await getAnalytics("occupancy", ql, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as Occ;
};
const play = (
  courtId: number,
  date: string,
  time: string,
  minutes = 60,
  status: BookingStatus = BookingStatus.CONFIRMED,
) => bookingRow({ userId: w.KA.user.id, courtId, date, time, minutes, status });
const cell = (d: Occ, dow: number, hour: number): Cell => {
  const c = d.days.find((x) => x.dayOfWeek === dow)?.cells.find((x) => x.hour === hour);
  if (!c) throw new Error(`Không có ô ${dow}/${hour}`);
  return c;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeVenueBookings(ids);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1168: thẻ tỷ lệ khớp /admin cùng kỳ 7 ngày, cùng cụm", () => {
  it("rate, hours, previousRate, diffPoints = computeOccupancy", async () => {
    await insertBookings([
      play(w.A1.id, "2026-12-14", "18:00", 120),
      play(w.A2.id, "2026-12-15", "07:00", 60),
      play(w.A1.id, "2026-12-16", "21:30", 90), // vượt giờ đóng cửa 22:00
      play(w.A1.id, "2026-12-08", "10:00", 60), // kỳ trước
      play(w.A1.id, "2026-12-09", "10:00", 60, BookingStatus.PENDING),
    ]);
    const q = { from: "2026-12-14", to: "2026-12-20", venueId: w.A.id };
    const d = await occ(q);
    const cur = await computeOccupancy({ from: q.from, to: q.to, venueId: w.A.id });
    const prev = await computeOccupancy({ from: "2026-12-07", to: "2026-12-13", venueId: w.A.id });
    expect(d.rate).toBe(cur.total.rate);
    expect(d.hours).toEqual(cur.hours.map((h) => h.hour));
    expect(d.previousRate).toBe(prev.total.rate);
    expect(d.diffPoints).toBe((cur.total.rate ?? 0) - (prev.total.rate ?? 0));
    expect(d.activeCourtCount).toBe(2);
    // Σ phút đặt các thứ theo giờ = phút đặt theo giờ của dashboard
    for (const h of cur.hours) {
      const sum = d.days.reduce(
        (n, day) => n + (day.cells.find((c) => c.hour === h.hour)?.bookedMinutes ?? 0),
        0,
      );
      expect(sum).toBe(h.bookedMinutes);
    }
  });
});

describe("TC-1170: ô thứ × giờ (AC-02.3, BR-07)", () => {
  it("mẫu số = số ngày cùng thứ × số sân × 60; PENDING tính, CANCELLED không; vượt giờ mở bị kẹp", async () => {
    // Tháng 12/2026: 5 Thứ Ba (1, 8, 15, 22, 29), 2 sân đang hoạt động ở cụm A
    await insertBookings([
      play(w.A1.id, "2026-12-01", "18:00", 60),
      play(w.A2.id, "2026-12-08", "18:00", 60, BookingStatus.PENDING),
      play(w.A1.id, "2026-12-15", "18:00", 60, BookingStatus.CANCELLED),
      play(w.A1.id, "2026-12-22", "21:00", 120), // 21:00–23:00, cụm đóng 22:00 → chỉ 60 phút
    ]);
    const d = await occ({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    const t18 = cell(d, 2, 18);
    expect(t18).toMatchObject({ capacityMinutes: 5 * 2 * 60, bookedMinutes: 120, rate: 20 });
    expect(cell(d, 2, 21)).toMatchObject({ bookedMinutes: 60 });
    expect(
      d.days
        .flatMap((x) => x.cells)
        .every((c) => c.rate === null || (c.rate >= 0 && c.rate <= 100)),
    ).toBe(true);
    // Chủ Nhật có 4 ngày
    expect(d.days.find((x) => x.dayOfWeek === 0)?.dayCount).toBe(4);
    expect(cell(d, 0, 6).capacityMinutes).toBe(4 * 2 * 60);
  });
  it("làm tròn nửa lên: 1 / 8 phút = 12,5% → 13", async () => {
    await insertBookings([play(w.A1.id, "2026-12-14", "10:00", 15)]);
    const d = await occ({ from: "2026-12-14", to: "2026-12-14", venueId: w.A.id });
    // 1 ngày, 2 sân: 120 phút; 15 phút = 12,5% → 13
    expect(cell(d, 1, 10)).toMatchObject({ bookedMinutes: 15, capacityMinutes: 120, rate: 13 });
  });
  it("khung ngoài giờ mở cửa của mọi cụm → rate null (Đóng cửa)", async () => {
    // Hai cụm hoạt động với giờ rời nhau: A 06:00–08:00, B 20:00–22:00 → các khung 8..19 đóng cửa
    const [a0, b0] = [w.A, w.B];
    await prisma.venue.update({
      where: { id: w.A.id },
      data: { openTime: "06:00", closeTime: "08:00" },
    });
    await prisma.venue.update({
      where: { id: w.B.id },
      data: { openTime: "20:00", closeTime: "22:00" },
    });
    try {
      const d = await occ({ from: "2026-12-14", to: "2026-12-20" });
      expect(cell(d, 1, 12)).toMatchObject({ capacityMinutes: 0, rate: null });
      expect(cell(d, 1, 6).rate).not.toBeNull();
    } finally {
      await prisma.venue.update({
        where: { id: a0.id },
        data: { openTime: a0.openTime, closeTime: a0.closeTime },
      });
      await prisma.venue.update({
        where: { id: b0.id },
        data: { openTime: b0.openTime, closeTime: b0.closeTime },
      });
    }
  });
});

describe("TC-1171: thứ không có ngày nào trong kỳ (QB-2)", () => {
  it("kỳ 1 ngày: dayCount = 0 cho 6 thứ còn lại, không chia cho 0; thứ tự Thứ Hai … Chủ Nhật", async () => {
    await insertBookings([play(w.A1.id, "2026-12-14", "10:00")]);
    const d = await occ({ from: "2026-12-14", to: "2026-12-14", venueId: w.A.id });
    expect(d.days.map((x) => x.dayOfWeek)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(d.days.map((x) => x.dayCount)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    for (const day of d.days.slice(1)) {
      expect(day.cells.every((c) => c.rate === null && c.capacityMinutes === 0)).toBe(true);
    }
    expect(cell(d, 1, 10).rate).toBe(50);
  });
});

describe("TC-1172: không có sân con phù hợp (AC-03.4)", () => {
  it("lọc môn không có sân ở cụm; sân ngừng; cụm ngừng", async () => {
    const sport2 = await createSport({ name: `QA Cầu lông ${uid()}` });
    const none = await occ({
      from: "2026-12-14",
      to: "2026-12-20",
      venueId: w.A.id,
      sportId: sport2.id,
    });
    expect(none).toMatchObject({
      hasActiveCourts: false,
      activeCourtCount: 0,
      days: [],
      hours: [],
      rate: null,
    });
    // môn chỉ có sân ngừng
    const sport3 = await createSport({ name: `QA Bóng đá ${uid()}` });
    await createCourt(w.A.id, sport3.id, { name: "Sân ngừng", isActive: false });
    expect(
      (await occ({ from: "2026-12-14", to: "2026-12-20", sportId: sport3.id })).hasActiveCourts,
    ).toBe(false);
    // cụm ngừng
    expect(
      (await occ({ from: "2026-12-14", to: "2026-12-20", venueId: w.X.id })).hasActiveCourts,
    ).toBe(false);
  });
  it("lọc môn áp cho cả tử và mẫu", async () => {
    const sport2 = await createSport({ name: `QA Cầu lông ${uid()}` });
    const A4 = await createCourt(w.A.id, sport2.id, { name: "Sân 4" });
    await insertBookings([
      play(w.A1.id, "2026-12-14", "10:00", 60),
      play(A4.id, "2026-12-14", "10:00", 60),
    ]);
    const q = { from: "2026-12-14", to: "2026-12-14", venueId: w.A.id };
    const d1 = await occ({ ...q, sportId: w.sport.id });
    expect(d1.activeCourtCount).toBe(2);
    expect(cell(d1, 1, 10)).toMatchObject({ bookedMinutes: 60, capacityMinutes: 120 });
    const d2 = await occ({ ...q, sportId: sport2.id });
    expect(d2.activeCourtCount).toBe(1);
    expect(cell(d2, 1, 10)).toMatchObject({ bookedMinutes: 60, capacityMinutes: 60, rate: 100 });
  });
});

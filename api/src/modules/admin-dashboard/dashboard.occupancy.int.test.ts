import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { prisma } from "../../lib/prisma";
import {
  addDaysToDateString,
  hhmmToMinutes,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../../utils/time";
import {
  DAY,
  type DashboardWorld,
  MINUTE,
  N0,
  bookingData,
  dashboardWorld,
  getDash,
  mkB,
  vn,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-040..TC-051: GET /api/admin/dashboard/occupancy (US-03, BR-06, BR-07, design 2.5)

let w: DashboardWorld;
// F: 00:00–24:00 (1 sân) – TC-043, TC-047; G: 06:00–22:00 (1 sân) – TC-045
let F: { id: number };
let F1: { id: number };
let G: { id: number };
let G1: { id: number };
const { CONFIRMED: C, CANCELLED: X, PENDING: P } = BookingStatus;

type Hour = {
  hour: number;
  label: string;
  bookedMinutes: number;
  capacityMinutes: number;
  rate: number | null;
};
type Occ = {
  range: number;
  from: string;
  to: string;
  hasActiveCourts: boolean;
  activeCourtCount: number;
  hasBookings: boolean;
  hours: Hour[];
  total: { bookedMinutes: number; capacityMinutes: number; rate: number | null };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  F = await w.venue("Đêm Xanh", { openTime: "00:00", closeTime: "24:00" });
  F1 = await w.court(F.id, "Sân 1");
  G = await w.venue("Một Sân", { openTime: "06:00", closeTime: "22:00" });
  G1 = await w.court(G.id, "Sân 1");
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeVenueBookings([w.A.id, w.B.id, w.X.id, w.E.id, F.id, G.id]);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const oc = async (query: Record<string, unknown> = {}): Promise<Occ> => {
  const res = await getDash("occupancy", await cookieFor(w.QL.user), query);
  expect(res.status).toBe(200);
  expect(res.headers["cache-control"]).toBe("no-store");
  expect(res.body.meta).toEqual({ serverTime: new Date().toISOString() });
  return res.body.data as Occ;
};
const hourOf = (o: Occ, h: number) => o.hours.find((x) => x.hour === h);
const bookedOf = (o: Occ) => Object.fromEntries(o.hours.map((h) => [h.hour, h.bookedMinutes]));

const book = (
  courtId: number,
  date: string,
  start: string,
  end: string,
  status: BookingStatus = C,
) => mkB({ userId: w.KA.user.id, courtId, startAt: vn(date, start), endAt: vn(date, end), status });

// ----- Hàm tham chiếu (TC-048): đọc TOÀN BỘ cụm / sân / đơn qua Prisma, cộng TỪNG PHÚT trong JS,
// không dùng dashboard.calc / dashboard.sql. Cùng quy tắc BR-06: sân đang hoạt động của cụm đang
// hoạt động (cả tử và mẫu), giờ mở cửa hiện tại, đơn chưa huỷ, kẹp ≤ 100%, làm tròn nửa lên.
const reference = async (now: Date, range: number, venueId?: number): Promise<Occ> => {
  const to = vietnamDateString(now);
  const from = addDaysToDateString(to, -(range - 1));
  const venues = (
    await prisma.venue.findMany({
      where: { isActive: true, ...(venueId !== undefined ? { id: venueId } : {}) },
      select: {
        openTime: true,
        closeTime: true,
        courts: { where: { isActive: true }, select: { id: true } },
      },
    })
  ).filter((v) => v.courts.length > 0);
  const courtHours = new Map<number, { open: number; close: number }>();
  const capPerMinute = new Array<number>(1440).fill(0);
  for (const v of venues) {
    const open = hhmmToMinutes(v.openTime);
    const close = hhmmToMinutes(v.closeTime);
    for (const c of v.courts) courtHours.set(c.id, { open, close });
    for (let m = open; m < close; m++) capPerMinute[m]! += v.courts.length * range;
  }
  const activeCourtCount = courtHours.size;
  const base = { range, from, to, activeCourtCount };
  if (activeCourtCount === 0) {
    return {
      ...base,
      hasActiveCourts: false,
      hasBookings: false,
      hours: [],
      total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
    };
  }
  const bookings = await prisma.booking.findMany({
    where: {
      courtId: { in: [...courtHours.keys()] },
      status: { in: HOLDING_STATUSES },
      startAt: {
        gte: vietnamDayStartUtc(from),
        lt: vietnamDayStartUtc(addDaysToDateString(to, 1)),
      },
    },
    select: { courtId: true, startAt: true, endAt: true },
  });
  const bookedPerMinute = new Array<number>(1440).fill(0);
  for (const b of bookings) {
    const hours = courtHours.get(b.courtId)!;
    const s = toVietnamParts(b.startAt).minuteOfDay;
    const e = s + Math.round((b.endAt.getTime() - b.startAt.getTime()) / MINUTE);
    for (let m = s; m < e && m < 1440; m++) {
      if (m >= hours.open && m < hours.close) bookedPerMinute[m]! += 1;
    }
  }
  const first = Math.floor(Math.min(...venues.map((v) => hhmmToMinutes(v.openTime))) / 60);
  const last = Math.ceil(Math.max(...venues.map((v) => hhmmToMinutes(v.closeTime))) / 60) - 1;
  const rate = (b: number, c: number) => (c === 0 ? null : Math.round((b * 100) / c));
  const hoursOut: Hour[] = [];
  let tb = 0;
  let tc = 0;
  for (let h = first; h <= last; h++) {
    let b = 0;
    let c = 0;
    for (let m = h * 60; m < h * 60 + 60; m++) {
      b += bookedPerMinute[m]!;
      c += capPerMinute[m]!;
    }
    const used = Math.min(b, c); // kẹp ≤ sức chứa (review admin-dashboard)
    tb += used;
    tc += c;
    const label = `${String(h).padStart(2, "0")}:00`;
    hoursOut.push({ hour: h, label, bookedMinutes: used, capacityMinutes: c, rate: rate(used, c) });
  }
  return {
    ...base,
    hasActiveCourts: true,
    hasBookings: hoursOut.some((h) => h.bookedMinutes > 0),
    hours: hoursOut,
    total: { bookedMinutes: tb, capacityMinutes: tc, rate: rate(tb, tc) },
  };
};

describe("admin-dashboard TC-040: ví dụ AC-03.1 (75%, trục 16 khung)", () => {
  it("cụm A, 20/11 – 26/11: khung 18 = 630 / 840 = 75%", async () => {
    for (let d = 0; d < 7; d++) {
      await book(w.A1.id, addDaysToDateString("2026-11-20", d), "18:00", "19:00");
    }
    for (const date of ["2026-11-20", "2026-11-21", "2026-11-22"]) {
      await book(w.A2.id, date, "18:00", "19:00");
    }
    await book(w.A2.id, "2026-11-23", "18:30", "19:00");

    const o = await oc({ venueId: w.A.id });
    expect(o).toMatchObject({
      range: 7,
      from: "2026-11-20",
      to: "2026-11-26",
      hasActiveCourts: true,
      activeCourtCount: 2,
      hasBookings: true,
    });
    expect(o.hours.map((h) => h.hour)).toEqual(Array.from({ length: 16 }, (_, k) => 6 + k));
    expect(o.hours.map((h) => h.label)).toEqual(
      Array.from({ length: 16 }, (_, k) => `${String(6 + k).padStart(2, "0")}:00`),
    );
    expect(hourOf(o, 18)).toEqual({
      hour: 18,
      label: "18:00",
      bookedMinutes: 630,
      capacityMinutes: 840,
      rate: 75,
    });
    expect(o.total).toEqual({ bookedMinutes: 630, capacityMinutes: 16 * 840, rate: 5 });
    expect(Object.keys(o).sort()).toEqual(
      [
        "activeCourtCount",
        "from",
        "hasActiveCourts",
        "hasBookings",
        "hours",
        "range",
        "to",
        "total",
      ].sort(),
    );
  });
});

describe("admin-dashboard TC-041: chỉ tính phần giao với khung", () => {
  it("18:30–19:30, 06:00–09:00, 21:30–22:00", async () => {
    await book(w.A1.id, "2026-11-26", "18:30", "19:30");
    await book(w.A1.id, "2026-11-25", "06:00", "09:00");
    await book(w.A2.id, "2026-11-24", "21:30", "22:00");
    const o = await oc({ venueId: w.A.id });
    const expected: Record<number, number> = { 6: 60, 7: 60, 8: 60, 18: 30, 19: 30, 21: 30 };
    for (const h of o.hours) expect(h.bookedMinutes, `khung ${h.hour}`).toBe(expected[h.hour] ?? 0);
  });
});

describe("admin-dashboard TC-042: cắt theo giờ mở cửa HIỆN TẠI", () => {
  it("A đổi 05:00–23:00 → đặt → đổi lại 06:00–22:00; B mở 06:30", async () => {
    await prisma.venue.update({
      where: { id: w.A.id },
      data: { openTime: "05:00", closeTime: "23:00" },
    });
    await book(w.A1.id, "2026-11-25", "05:00", "07:00");
    await book(w.A1.id, "2026-11-25", "21:00", "23:00");
    await prisma.venue.update({
      where: { id: w.A.id },
      data: { openTime: "06:00", closeTime: "22:00" },
    });
    await book(w.B1.id, "2026-11-25", "06:00", "07:00");

    const a = await oc({ venueId: w.A.id });
    expect(hourOf(a, 5)).toBeUndefined();
    expect(hourOf(a, 22)).toBeUndefined();
    expect(hourOf(a, 6)?.bookedMinutes).toBe(60);
    expect(hourOf(a, 21)?.bookedMinutes).toBe(60);
    expect(a.total.bookedMinutes).toBe(120);

    const b = await oc({ venueId: w.B.id });
    expect(b.hours[0]?.hour).toBe(6);
    expect(hourOf(b, 6)).toMatchObject({ capacityMinutes: 30 * 1 * 7, bookedMinutes: 30 });
  });
});

describe("admin-dashboard TC-043: đóng 24:00, cụm 00:00–24:00", () => {
  it("B 23:00–24:00 → khung 23; F đủ 24 khung, khung 0 +60, khung 23 +30", async () => {
    await book(w.B1.id, "2026-11-25", "23:00", "24:00");
    const b = await oc({ venueId: w.B.id });
    expect(b.hours[b.hours.length - 1]?.hour).toBe(23);
    expect(hourOf(b, 23)?.bookedMinutes).toBe(60);

    await book(F1.id, "2026-11-24", "00:00", "01:00");
    await book(F1.id, "2026-11-24", "23:30", "24:00");
    const f = await oc({ venueId: F.id });
    expect(f.hours.map((h) => h.hour)).toEqual(Array.from({ length: 24 }, (_, k) => k));
    expect(hourOf(f, 0)?.bookedMinutes).toBe(60);
    expect(hourOf(f, 23)?.bookedMinutes).toBe(30);
    expect(f.total.bookedMinutes).toBe(90);
  });
});

describe("admin-dashboard TC-044: đơn huỷ, sân / cụm ngừng", () => {
  it("A: bỏ X và A3, tính P; X → hasActiveCourts false", async () => {
    await book(w.A1.id, "2026-11-25", "18:00", "19:00", X);
    await book(w.A3.id, "2026-11-25", "18:00", "19:00");
    await book(w.A1.id, "2026-11-25", "19:00", "20:00", P);
    await book(w.X1.id, "2026-11-25", "18:00", "19:00");
    const a = await oc({ venueId: w.A.id });
    expect(a.activeCourtCount).toBe(2);
    expect(hourOf(a, 18)).toMatchObject({ bookedMinutes: 0, capacityMinutes: 840 });
    expect(hourOf(a, 19)?.bookedMinutes).toBe(60);

    const x = await oc({ venueId: w.X.id });
    expect(x).toMatchObject({
      hasActiveCourts: false,
      activeCourtCount: 0,
      hasBookings: false,
      hours: [],
      total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
    });
  });
});

describe("admin-dashboard TC-045: mỗi khung ≤ 100%", () => {
  it("2 đơn trùng giờ mỗi ngày trên 1 sân: bookedMinutes kẹp = cap, rate 100, total = Σ đã kẹp", async () => {
    const rows: Prisma.BookingCreateManyInput[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDaysToDateString("2026-11-20", d);
      for (let k = 0; k < 2; k++) {
        rows.push(
          bookingData({ userId: w.KA.user.id, courtId: G1.id, startAt: vn(date, "18:00") }),
        );
      }
    }
    await prisma.booking.createMany({ data: rows });
    const g = await oc({ venueId: G.id });
    expect(hourOf(g, 18)).toMatchObject({ bookedMinutes: 420, capacityMinutes: 420, rate: 100 });
    expect(g.total.bookedMinutes).toBe(420);
    expect(g.total.rate).toBeLessThanOrEqual(100);
    for (const h of g.hours) expect(h.rate ?? 0).toBeLessThanOrEqual(100);
  });
});

describe("admin-dashboard TC-046, TC-051: 'Đóng cửa' giữa trục (tất cả cụm)", () => {
  it("chỉ G1 06–12 và G2 14–22 hoạt động: khung 12, 13 null, không vào tổng", async () => {
    // Tạm ngừng mọi cụm đang hoạt động khác (DB test dùng chung; file chạy tuần tự) rồi khôi phục
    const others = await prisma.venue.findMany({ where: { isActive: true }, select: { id: true } });
    const g1 = await w.venue("G1", { openTime: "06:00", closeTime: "12:00" });
    const g2 = await w.venue("G2", { openTime: "14:00", closeTime: "22:00" });
    const c1 = await w.court(g1.id, "Sân 1");
    const c2 = await w.court(g2.id, "Sân 1");
    await prisma.venue.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { isActive: false },
    });
    try {
      await book(c1.id, "2026-11-25", "06:00", "07:00");
      await book(c2.id, "2026-11-25", "20:00", "21:30");
      const o = await oc();
      expect(o.hours.map((h) => h.hour)).toEqual(Array.from({ length: 16 }, (_, k) => 6 + k));
      expect(hourOf(o, 12)).toMatchObject({ capacityMinutes: 0, rate: null, bookedMinutes: 0 });
      expect(hourOf(o, 13)).toMatchObject({ capacityMinutes: 0, rate: null });
      expect(hourOf(o, 11)?.capacityMinutes).toBe(420);
      expect(hourOf(o, 14)?.capacityMinutes).toBe(420);
      expect(hourOf(o, 6)).toMatchObject({ bookedMinutes: 60, rate: 14 });
      expect(hourOf(o, 20)?.bookedMinutes).toBe(60);
      expect(hourOf(o, 21)?.bookedMinutes).toBe(30);
      expect(o.activeCourtCount).toBe(2);
      // 14 khung có sức chứa × 420 phút; Σ phút đã đặt 150
      expect(o.total).toEqual({ bookedMinutes: 150, capacityMinutes: 14 * 420, rate: 3 });
      expect(o).toEqual(await reference(N0, 7));
    } finally {
      await prisma.venue.updateMany({
        where: { id: { in: others.map((o) => o.id) } },
        data: { isActive: true },
      });
      await wipeVenueBookings([g1.id, g2.id]);
      await prisma.venue.updateMany({
        where: { id: { in: [g1.id, g2.id] } },
        data: { isActive: false },
      });
    }
  });
});

describe("admin-dashboard TC-047: khoảng 7 / 30, gồm phần còn lại hôm nay", () => {
  it("range vắng = 7; 7 và 30 đúng biên ngày VN", async () => {
    await book(F1.id, "2026-11-19", "08:00", "09:00"); // ngoài 7
    await book(F1.id, "2026-11-20", "00:00", "01:00"); // 2026-11-19T17:00Z – trong 7
    await book(F1.id, "2026-11-26", "20:00", "21:00"); // hôm nay sau N0
    await book(F1.id, "2026-10-28", "08:00", "09:00"); // trong 30
    await book(F1.id, "2026-10-27", "23:00", "24:00"); // ngoài 30
    await book(F1.id, "2026-11-27", "06:00", "07:00"); // ngày mai
    const def = await oc({ venueId: F.id });
    const seven = await oc({ venueId: F.id, range: "7" });
    expect(def).toEqual(seven);
    expect(seven).toMatchObject({ range: 7, from: "2026-11-20", to: "2026-11-26" });
    expect(seven.total.bookedMinutes).toBe(120);
    expect(bookedOf(seven)).toMatchObject({ 0: 60, 20: 60, 8: 0, 6: 0, 23: 0 });
    expect(hourOf(seven, 10)?.capacityMinutes).toBe(60 * 1 * 7);

    const thirty = await oc({ venueId: F.id, range: "30" });
    expect(thirty).toMatchObject({ range: 30, from: "2026-10-28", to: "2026-11-26" });
    expect(thirty.total.bookedMinutes).toBe(240);
    expect(bookedOf(thirty)).toMatchObject({ 0: 60, 8: 120, 20: 60, 23: 0, 6: 0 });
    expect(hourOf(thirty, 10)?.capacityMinutes).toBe(60 * 1 * 30);
  });
});

describe("admin-dashboard TC-049, TC-050: rỗng", () => {
  it("A không có đơn: 16 khung 0%, hasBookings false; E: hasActiveCourts false", async () => {
    const a = await oc({ venueId: w.A.id });
    expect(a.hours).toHaveLength(16);
    expect(a.hours.every((h) => h.rate === 0 && h.bookedMinutes === 0)).toBe(true);
    expect(a.hasBookings).toBe(false);
    expect(a.total).toEqual({ bookedMinutes: 0, capacityMinutes: 16 * 840, rate: 0 });
    const e = await oc({ venueId: w.E.id });
    expect(e).toMatchObject({ hasActiveCourts: false, activeCourtCount: 0, hours: [] });
  });

  it("TC-050: chỉ có đơn 04:00–05:00 (ngoài giờ mở cửa) → không khung nào cộng", async () => {
    await book(w.A1.id, "2026-11-25", "04:00", "05:00");
    await book(w.A2.id, "2026-11-24", "05:30", "06:00");
    const a = await oc({ venueId: w.A.id });
    expect(a.hasBookings).toBe(false);
    expect(a.total.bookedMinutes).toBe(0);
  });
});

// ----- TC-048: đối chiếu SQL với hàm tham chiếu JS trên 300 đơn ngẫu nhiên -----

// PRNG có hạt giống (mulberry32) – lệch thì in hạt giống để tái hiện
const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("admin-dashboard TC-048: SQL lấp đầy = hàm tham chiếu JS", () => {
  const SEED = 20261126;

  it(`300 đơn ngẫu nhiên (hạt giống ${SEED}), range 7 / 30, có / không venueId`, async () => {
    const rnd = mulberry32(SEED);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const R1 = await w.venue("R1", { openTime: "06:30", closeTime: "22:00" });
    const R2 = await w.venue("R2", { openTime: "00:00", closeTime: "24:00" });
    const R3 = await w.venue("R3", { openTime: "05:00", closeTime: "24:00", isActive: false });
    const R4 = await w.venue("R4", { openTime: "08:30", closeTime: "12:00" });
    const courts = [
      await w.court(R1.id, "Sân 1"),
      await w.court(R1.id, "Sân 2"),
      await w.court(R1.id, "Sân 3"),
      await w.court(R1.id, "Sân 4", false),
      await w.court(R2.id, "Sân 1"),
      await w.court(R2.id, "Sân 2"),
      await w.court(R3.id, "Sân 1"),
      await w.court(R3.id, "Sân 2"),
      await w.court(R4.id, "Sân 1"),
    ];
    const statuses = [C, C, C, BookingStatus.CHECKED_IN, P, X];
    const rows: Prisma.BookingCreateManyInput[] = [];
    for (let k = 0; k < 300; k++) {
      const date = addDaysToDateString("2026-11-26", -Math.floor(rnd() * 36) + 2);
      // bắt đầu theo bước 15 phút (gồm phút lẻ :15 / :45), dài 15..180 phút, không qua nửa đêm
      const start = Math.floor(rnd() * 96) * 15;
      const dur = Math.min(15 * (1 + Math.floor(rnd() * 12)), 1440 - start);
      const startAt = new Date(vietnamDayStartUtc(date).getTime() + start * MINUTE);
      rows.push(
        bookingData({
          userId: w.KA.user.id,
          courtId: pick(courts).id,
          startAt,
          endAt: new Date(startAt.getTime() + dur * MINUTE),
          status: pick(statuses),
        }),
      );
    }
    await prisma.booking.createMany({ data: rows });

    try {
      for (const now of [N0, new Date(N0.getTime() + 3 * DAY + 13 * 3_600_000)]) {
        vi.setSystemTime(now);
        for (const range of [7, 30]) {
          for (const venueId of [undefined, R1.id, R2.id, R3.id, R4.id]) {
            const query: Record<string, unknown> = { range: String(range) };
            if (venueId !== undefined) query["venueId"] = venueId;
            const api = await oc(query);
            const ref = await reference(now, range, venueId);
            expect(
              api,
              `hạt giống ${SEED}, now ${now.toISOString()}, ${JSON.stringify(query)}`,
            ).toEqual(ref);
          }
        }
      }
      // Dữ liệu ngẫu nhiên phải thật sự có đơn bị cắt / huỷ / sân ngừng để phép đối chiếu có nghĩa
      const r1 = await reference(N0, 30, R1.id);
      expect(r1.hasBookings).toBe(true);
    } finally {
      await wipeVenueBookings([R1.id, R2.id, R3.id, R4.id]);
      await prisma.venue.updateMany({
        where: { id: { in: [R1.id, R2.id, R4.id] } },
        data: { isActive: false },
      });
    }
  });
});

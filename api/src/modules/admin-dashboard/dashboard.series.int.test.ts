import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type DashboardWorld,
  N0,
  type RevenuePeriodBody,
  dashboardWorld,
  getDash,
  mkB,
  periodOf,
  vn,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// ui-polish đợt 2 (design-wave2 mục 1): `series` doanh thu theo ngày của GET /dashboard/revenue

let w: DashboardWorld;
const { CONFIRMED: C, CHECKED_IN: I, CANCELLED: X, PENDING: P } = BookingStatus;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0); // 26/11/2026 10:00 VN (Thứ Năm)
  await wipeVenueBookings([w.A.id, w.B.id, w.X.id, w.E.id]);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

type Body = { data: { venueId: number | null; periods: RevenuePeriodBody[] } };

const rv = async (query: Record<string, unknown> = {}): Promise<Body> => {
  const res = await getDash("revenue", await cookieFor(w.QL.user), query);
  expect(res.status).toBe(200);
  return res.body as Body;
};
const rvA = () => rv({ venueId: w.A.id });

const at = (
  date: string,
  time: string,
  price: number,
  status: BookingStatus = C,
  courtId?: number,
) =>
  mkB({
    userId: w.KA.user.id,
    courtId: courtId ?? w.A1.id,
    startAt: vn(date, time),
    status,
    price,
  });

const seriesOf = (b: Body, key: string) => periodOf(b, key).series;
const sum = (s: { amount: string }[]) => s.reduce((t, x) => t + BigInt(x.amount), 0n).toString();
const amountOn = (b: Body, key: string, date: string) =>
  seriesOf(b, key).find((x) => x.date === date)?.amount;

describe("series: cấu trúc và số phần tử", () => {
  it('không có đơn: today 7, week 7, month 30 phần tử, mọi ngày "0", ngày tăng dần', async () => {
    const b = await rvA();
    expect(seriesOf(b, "today").map((x) => x.date)).toEqual([
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
    ]);
    expect(seriesOf(b, "week")).toHaveLength(7);
    expect(seriesOf(b, "week")[0]?.date).toBe("2026-11-23");
    expect(seriesOf(b, "week")[6]?.date).toBe("2026-11-29");
    expect(seriesOf(b, "month")).toHaveLength(30);
    for (const p of b.data.periods) {
      expect(p.series.every((x) => x.amount === "0")).toBe(true);
      const dates = p.series.map((x) => x.date);
      expect([...dates].sort()).toEqual(dates);
    }
  });
});

describe('series: tổng bằng amount, ngày trống = "0"', () => {
  it("tổng series week / month = amount; today lấy đúng ngày", async () => {
    await at("2026-11-20", "18:00", 1_000); // today−6 (ngoài tuần, trong tháng)
    await at("2026-11-23", "18:00", 20_000);
    await at("2026-11-23", "19:00", 300_000, I, w.A2.id);
    await at("2026-11-26", "18:00", 4_000_000);
    await at("2026-11-29", "18:00", 50_000_000); // tương lai trong tuần
    await at("2026-11-19", "18:00", 600_000_000); // today−7: ngoài series today
    const b = await rvA();
    expect(sum(seriesOf(b, "week"))).toBe(periodOf(b, "week").amount);
    expect(sum(seriesOf(b, "month"))).toBe(periodOf(b, "month").amount);
    expect(sum(seriesOf(b, "week"))).toBe("54320000");
    expect(amountOn(b, "week", "2026-11-23")).toBe("320000");
    expect(amountOn(b, "week", "2026-11-24")).toBe("0");
    expect(amountOn(b, "week", "2026-11-29")).toBe("50000000");
    expect(amountOn(b, "today", "2026-11-20")).toBe("1000");
    expect(amountOn(b, "today", "2026-11-26")).toBe("4000000");
    expect(seriesOf(b, "today")).toHaveLength(7);
    expect(amountOn(b, "today", "2026-11-19")).toBeUndefined();
    expect(sum(seriesOf(b, "today"))).toBe("4321000");
  });
});

describe("series: ranh giới nửa đêm giờ VN", () => {
  it("23:30 ngày 25 và 00:30 ngày 26 rơi đúng ngày", async () => {
    await at("2026-11-25", "23:30", 1_000);
    await at("2026-11-26", "00:30", 20_000);
    const b = await rvA();
    expect(amountOn(b, "today", "2026-11-25")).toBe("1000");
    expect(amountOn(b, "today", "2026-11-26")).toBe("20000");
    expect(amountOn(b, "week", "2026-11-25")).toBe("1000");
    expect(amountOn(b, "month", "2026-11-26")).toBe("20000");
  });
});

describe("series: trạng thái và lọc cụm", () => {
  it("CANCELLED và PENDING không tính", async () => {
    await at("2026-11-26", "15:00", 100_000, P);
    await at("2026-11-26", "15:00", 800_000, X, w.A2.id);
    await at("2026-11-26", "15:00", 7_000, C, w.A3.id);
    const b = await rvA();
    expect(amountOn(b, "today", "2026-11-26")).toBe("7000");
    expect(sum(seriesOf(b, "month"))).toBe("7000");
  });

  it("lọc venueId: A, B tách riêng; không lọc cộng thêm đúng số đơn", async () => {
    vi.setSystemTime(vn("2031-03-12", "10:00"));
    const before = await rv();
    await at("2031-03-12", "18:00", 300_000, C, w.A1.id);
    await at("2031-03-12", "18:00", 500_000, C, w.B1.id);
    await at("2031-03-11", "18:00", 90_000, C, w.X1.id); // cụm ngừng vẫn tính
    const a = await rv({ venueId: w.A.id });
    const bb = await rv({ venueId: w.B.id });
    const all = await rv();
    expect(amountOn(a, "today", "2031-03-12")).toBe("300000");
    expect(amountOn(bb, "today", "2031-03-12")).toBe("500000");
    expect(amountOn(a, "today", "2031-03-11")).toBe("0");
    const grew = (date: string) =>
      (
        BigInt(amountOn(all, "month", date) ?? "0") - BigInt(amountOn(before, "month", date) ?? "0")
      ).toString();
    expect(grew("2031-03-12")).toBe("800000");
    expect(grew("2031-03-11")).toBe("90000");
  });

  it('cụm không có sân con: đủ ngày, toàn "0"', async () => {
    const b = await rv({ venueId: w.E.id });
    expect(seriesOf(b, "today")).toHaveLength(7);
    expect(seriesOf(b, "week")).toHaveLength(7);
    expect(seriesOf(b, "month")).toHaveLength(30);
    expect(b.data.periods.every((p) => p.series.every((x) => x.amount === "0"))).toBe(true);
  });
});

describe("series: tuần vắt sang tháng sau", () => {
  it("now = Thứ Hai 30/11: week 30/11 – 06/12; month chỉ tới 30/11; today lùi 6 ngày", async () => {
    vi.setSystemTime(new Date("2026-11-30T03:00:00.000Z"));
    await at("2026-12-03", "18:00", 1_000);
    await at("2026-12-06", "23:00", 20_000);
    await at("2026-12-07", "00:00", 300_000);
    await at("2026-11-30", "18:00", 4_000_000);
    await at("2026-11-25", "18:00", 50_000);
    const b = await rvA();
    expect(seriesOf(b, "week").map((x) => x.date)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(sum(seriesOf(b, "week"))).toBe(periodOf(b, "week").amount);
    expect(sum(seriesOf(b, "week"))).toBe("4021000");
    expect(amountOn(b, "week", "2026-12-06")).toBe("20000");
    expect(seriesOf(b, "month")).toHaveLength(30);
    expect(sum(seriesOf(b, "month"))).toBe(periodOf(b, "month").amount);
    expect(seriesOf(b, "today")[0]?.date).toBe("2026-11-24");
    expect(amountOn(b, "today", "2026-11-25")).toBe("50000");
    expect(amountOn(b, "today", "2026-11-30")).toBe("4000000");
  });
});

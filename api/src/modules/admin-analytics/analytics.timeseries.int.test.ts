import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW_A, getAnalytics, mkExpense, wipeExpenses } from "../../../test/analyticsFixtures";
import { bookingRow, insertBookings } from "../../../test/exportFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics TC-1159..TC-1165 (A2 timeseries: biểu đồ theo thời gian, BR-05, BR-08, BR-10)

type Point = {
  key: string;
  from: string;
  to: string;
  partial: boolean;
  count: number;
  minutes: number;
  revenue: string;
  cost: string | null;
  profit: string | null;
  previousRevenue: string | null;
};

let w: DashboardWorld;
let ql: string;
let ids: number[];

const order = (date: string, o: { time?: string; price?: number; minutes?: number } = {}) =>
  bookingRow({
    userId: w.KA.user.id,
    courtId: w.A1.id,
    date,
    time: o.time ?? "18:00",
    ...(o.price === undefined ? {} : { price: o.price }),
    ...(o.minutes === undefined ? {} : { minutes: o.minutes }),
  });

const ts = async (q: Record<string, unknown>) => {
  const res = await getAnalytics("timeseries", ql, { venueId: w.A.id, ...q });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as {
    group: string;
    previous: { from: string; to: string } | null;
    points: Point[];
    totals: {
      count: number;
      minutes: number;
      revenue: string;
      cost: string | null;
      profit: string | null;
    };
  };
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
  await wipeExpenses(ids);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses(ids);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1159: kỳ 01/12 - 31/12 theo tuần (AC-02.1)", () => {
  it("5 điểm đúng khoảng; điểm không có đơn ghi 0; key là Thứ Hai", async () => {
    await insertBookings([
      order("2026-12-08", { price: 100_000 }),
      order("2026-12-15", { price: 200_000, minutes: 90 }),
      order("2026-12-16", { price: 50_000 }),
    ]);
    const d = await ts({ from: "2026-12-01", to: "2026-12-31", group: "week", compare: "0" });
    expect(d.group).toBe("week");
    expect(d.points.map((p) => [p.key, p.from, p.to, p.partial])).toEqual([
      ["2026-11-30", "2026-12-01", "2026-12-06", true],
      ["2026-12-07", "2026-12-07", "2026-12-13", false],
      ["2026-12-14", "2026-12-14", "2026-12-20", false],
      ["2026-12-21", "2026-12-21", "2026-12-27", false],
      ["2026-12-28", "2026-12-28", "2026-12-31", true],
    ]);
    expect(d.points.map((p) => p.revenue)).toEqual(["0", "100000", "250000", "0", "0"]);
    expect(d.points.map((p) => p.count)).toEqual([0, 1, 2, 0, 0]);
    expect(d.points[2]?.minutes).toBe(150);
  });
});

describe("TC-1160: totals = A1 = Σ điểm, lợi nhuận điểm = doanh thu − chi phí (BR-08)", () => {
  it.each(["day", "week", "month"])("độ chia %s, kỳ cắt ngang hai tháng", async (group) => {
    const u = w.QL.user.id;
    await mkExpense({ venueId: w.A.id, month: "2026-11", amount: 30_000_007, userId: u });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "WATER",
      amount: 10_000_000,
      userId: u,
    });
    await insertBookings([
      order("2026-11-18", { price: 120_000 }),
      order("2026-11-30", { price: 80_000 }),
      order("2026-12-01", { price: 75_000, time: "00:30" }),
      order("2026-12-12", { price: 310_000 }),
      order("2026-12-20", { price: 45_000 }),
    ]);
    const q = { from: "2026-11-16", to: "2026-12-20" };
    const d = await ts({ ...q, group });
    const s = (await getAnalytics("summary", ql, { ...q, venueId: w.A.id })).body.data;
    expect(d.totals).toEqual({
      count: s.bookings.value,
      minutes: s.soldMinutes.value,
      revenue: s.revenue.value,
      cost: s.cost.value,
      profit: s.profit.value,
    });
    const add = (f: (p: Point) => string) =>
      d.points.reduce((n, p) => n + BigInt(f(p)), 0n).toString();
    expect(add((p) => p.revenue)).toBe(d.totals.revenue);
    expect(add((p) => p.cost ?? "0")).toBe(d.totals.cost);
    expect(add((p) => p.profit ?? "0")).toBe(d.totals.profit);
    for (const p of d.points) {
      expect(BigInt(p.profit ?? "0")).toBe(BigInt(p.revenue) - BigInt(p.cost ?? "0"));
    }
  });
});

describe("TC-1161: đơn sát nửa đêm rơi vào hai điểm khác nhau (BR-04, BR-05)", () => {
  it("Chủ Nhật 23:30 và Thứ Hai 00:30; 31/12 23:30 và 01/01 00:30; 00:00 thuộc ngày mới", async () => {
    await insertBookings([
      order("2026-12-13", { time: "23:30", minutes: 30, price: 1_000 }), // CN
      order("2026-12-14", { time: "00:30", minutes: 30, price: 2_000 }), // T2
      order("2026-12-31", { time: "23:30", minutes: 30, price: 4_000 }),
      order("2027-01-01", { time: "00:30", minutes: 30, price: 8_000 }),
      order("2026-12-15", { time: "00:00", minutes: 30, price: 16_000 }),
    ]);
    const week = await ts({ from: "2026-12-07", to: "2026-12-20", group: "week", compare: "0" });
    expect(week.points.map((p) => p.revenue)).toEqual(["1000", "18000"]);
    const month = await ts({ from: "2026-12-01", to: "2027-01-31", group: "month", compare: "0" });
    expect(month.points.map((p) => p.revenue)).toEqual(["23000", "8000"]);
    const day = await ts({ from: "2026-12-14", to: "2026-12-15", group: "day", compare: "0" });
    expect(day.points.map((p) => p.revenue)).toEqual(["2000", "16000"]);
  });
});

describe("TC-1162: group thiếu → autoGroup; day 93 ngày → 400; 366 ngày (BR-05)", () => {
  it.each([
    ["2026-12-01", "2026-12-20", "day"],
    ["2026-10-20", "2026-12-18", "week"],
    ["2026-06-01", "2026-12-17", "month"],
  ])("%s – %s → %s", async (from, to, group) => {
    expect((await ts({ from, to })).group).toBe(group);
  });
  it("day: 92 ngày hợp lệ, 93 ngày → 400", async () => {
    expect((await ts({ from: "2026-10-01", to: "2026-12-31", group: "day" })).points).toHaveLength(
      92,
    );
    const bad = await getAnalytics("timeseries", ql, {
      from: "2026-10-01",
      to: "2027-01-01",
      group: "day",
    });
    expect(bad.status).toBe(400);
  });
  it("366 ngày: ≤ 53 điểm tuần, ≤ 13 điểm tháng", async () => {
    const q = { from: "2028-01-01", to: "2028-12-31", compare: "0" };
    expect((await ts({ ...q, group: "week" })).points.length).toBeLessThanOrEqual(53);
    expect((await ts({ ...q, group: "month" })).points).toHaveLength(12);
  });
});

describe("TC-1163: đường doanh thu kỳ trước (AC-04.4, TQ-2)", () => {
  it("điểm i gắn điểm i của kỳ trước; điểm thừa bỏ, thiếu → null", async () => {
    await insertBookings([
      order("2026-10-27", { price: 11_000 }), // tuần 26/10 của tháng 10
      order("2026-11-03", { price: 22_000 }), // tuần 02/11
      order("2026-12-02", { price: 33_000 }),
    ]);
    // Tháng 12 (5 tuần) so với tháng 11 (6 tuần): điểm thừa bỏ
    const dec = await ts({ from: "2026-12-01", to: "2026-12-31", group: "week" });
    expect(dec.previous).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(dec.points).toHaveLength(5);
    expect(dec.points.map((p) => p.previousRevenue)).toEqual(["0", "22000", "0", "0", "0"]);
    // Tháng 11 (6 tuần) so với tháng 10 (5 tuần): điểm thiếu → null
    const nov = await ts({ from: "2026-11-01", to: "2026-11-30", group: "week" });
    expect(nov.points).toHaveLength(6);
    expect(nov.points.map((p) => p.previousRevenue)).toEqual(["0", "0", "0", "0", "11000", null]);
  });
  it("compare=0 hoặc không có kỳ trước → mọi previousRevenue là null", async () => {
    const off = await ts({ from: "2026-12-01", to: "2026-12-31", group: "week", compare: "0" });
    expect(off.points.every((p) => p.previousRevenue === null)).toBe(true);
    const none = await ts({ from: "2000-01-01", to: "2000-12-31", group: "month" });
    expect(none.previous).toBeNull();
    expect(none.points.every((p) => p.previousRevenue === null)).toBe(true);
  });
});

describe("TC-1164: lọc môn ẩn chi phí (BR-12)", () => {
  it("cost, profit null; revenue, count, minutes vẫn có", async () => {
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000_000, userId: w.QL.user.id });
    await insertBookings([order("2026-12-02", { price: 5_000 })]);
    const d = await ts({ from: "2026-12-01", to: "2026-12-07", sportId: w.sport.id, group: "day" });
    expect(d.points.every((p) => p.cost === null && p.profit === null)).toBe(true);
    expect(d.totals.cost).toBeNull();
    expect(d.totals.profit).toBeNull();
    expect(d.totals.revenue).toBe("5000");
    expect(d.totals.count).toBe(1);
  });
});

describe("TC-1165: chi phí điểm tuần vắt qua tháng (BR-10)", () => {
  it("28/12 - 03/01: 4 ngày tháng 12 (ngày 31 nhận phần dư) + 3 ngày tháng 1", async () => {
    const u = w.QL.user.id;
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 10_000_000, userId: u });
    const noJan = await ts({ from: "2026-12-28", to: "2027-01-03", group: "week", compare: "0" });
    expect(noJan.points).toHaveLength(1);
    expect(noJan.points[0]?.partial).toBe(false);
    expect(noJan.points[0]?.cost).toBe(String(322_580 * 3 + 322_600));
    await mkExpense({ venueId: w.A.id, month: "2027-01", amount: 3_100_000, userId: u });
    const withJan = await ts({ from: "2026-12-28", to: "2027-01-03", group: "week", compare: "0" });
    expect(withJan.points[0]?.cost).toBe(String(322_580 * 3 + 322_600 + 100_000 * 3));
    expect(withJan.totals.cost).toBe(withJan.points[0]?.cost);
  });
});

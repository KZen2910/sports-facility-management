import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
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
import { type AnalyticsGroup, buckets } from "./analytics.periods";

// admin-analytics TC-1174..TC-1179 (A5 customers: khách mới / quay lại, BR-09, Q14)

type Pt = {
  key: string;
  from: string;
  to: string;
  partial: boolean;
  newCustomers: number;
  returningCustomers: number;
};
type Cust = {
  group: string;
  points: Pt[];
  totals: { newCustomers: number; returningCustomers: number };
};

let w: DashboardWorld;
let ql: string;
let ids: number[];
let X: Awaited<ReturnType<typeof createCustomer>>;
let Y: Awaited<ReturnType<typeof createCustomer>>;
let Z: Awaited<ReturnType<typeof createCustomer>>;

const cust = async (q: Record<string, unknown>) => {
  const res = await getAnalytics("customers", ql, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { data: Cust };
};
const play = (
  userId: number,
  courtId: number,
  date: string,
  o: { time?: string; status?: BookingStatus } = {},
) =>
  bookingRow({
    userId,
    courtId,
    date,
    time: o.time ?? "18:00",
    ...(o.status === undefined ? {} : { status: o.status }),
  });
const pairs = (d: Cust) => d.points.map((p) => [p.newCustomers, p.returningCustomers]);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
  [X, Y, Z] = [await createCustomer(), await createCustomer(), await createCustomer()];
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

const seed = () =>
  insertBookings([
    play(X.user.id, w.A1.id, "2026-10-05"), // X đã có đơn trước kỳ
    play(X.user.id, w.A1.id, "2026-12-08"),
    play(Y.user.id, w.A1.id, "2026-12-09"),
    play(Y.user.id, w.A1.id, "2026-12-09", { time: "20:00" }), // cùng điểm: chỉ đếm 1
    play(Y.user.id, w.A1.id, "2026-12-15"),
    play(Z.user.id, w.A1.id, "2026-12-22"),
  ]);

describe("TC-1174, TC-1175: mới / quay lại theo điểm và tổng kỳ (AC-02.4, BR-09)", () => {
  it("theo tuần: điểm không có khách ghi 0; tổng mỗi khách một lần", async () => {
    await seed();
    const { data } = await cust({
      from: "2026-12-01",
      to: "2026-12-31",
      group: "week",
      venueId: w.A.id,
    });
    expect(data.points.map((p) => p.from)).toEqual([
      "2026-12-01",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    expect(pairs(data)).toEqual([
      [0, 0],
      [1, 1], // Y mới, X quay lại
      [0, 1], // Y quay lại
      [1, 0], // Z mới
      [0, 0],
    ]);
    // Tổng cả kỳ: X quay lại; Y, Z mới. Σ returning của điểm (2) > tổng kỳ (1)
    expect(data.totals).toEqual({ newCustomers: 2, returningCustomers: 1 });
    expect(data.points.reduce((n, p) => n + p.returningCustomers, 0)).toBeGreaterThan(
      data.totals.returningCustomers,
    );
  });
});

describe("TC-1176: đơn huỷ và PENDING không tính", () => {
  it("khách chỉ có đơn huỷ / PENDING trước đó vẫn là mới; đơn huỷ trong kỳ không tạo khách", async () => {
    const W = await createCustomer();
    const V = await createCustomer();
    await insertBookings([
      play(W.user.id, w.A1.id, "2026-11-10", { status: BookingStatus.CANCELLED }),
      play(W.user.id, w.A1.id, "2026-11-11", { status: BookingStatus.PENDING }),
      play(W.user.id, w.A1.id, "2026-12-02"),
      play(V.user.id, w.A1.id, "2026-12-03", { status: BookingStatus.CANCELLED }),
      play(V.user.id, w.A1.id, "2026-12-04", { status: BookingStatus.PENDING }),
    ]);
    const { data } = await cust({
      from: "2026-12-01",
      to: "2026-12-07",
      group: "day",
      venueId: w.A.id,
    });
    expect(data.totals).toEqual({ newCustomers: 1, returningCustomers: 0 });
    expect(data.points.find((p) => p.from === "2026-12-02")).toMatchObject({ newCustomers: 1 });
    expect(data.points.find((p) => p.from === "2026-12-03")).toMatchObject({ newCustomers: 0 });
  });
});

describe("TC-1177: theo cùng bộ lọc (Q14)", () => {
  it("khách quen cụm A lần đầu sang cụm B: lọc B → mới; lọc A → quay lại; lọc môn tương tự", async () => {
    const K = await createCustomer();
    const sport2 = await createSport({ name: `QA Cầu lông ${uid()}` });
    const A4 = await createCourt(w.A.id, sport2.id, { name: "Sân 4" });
    await insertBookings([
      play(K.user.id, w.A1.id, "2031-11-02"),
      play(K.user.id, w.B1.id, "2031-12-03"),
      play(K.user.id, A4.id, "2031-12-04"),
      play(K.user.id, w.A1.id, "2031-12-05"),
    ]);
    const q = { from: "2031-12-01", to: "2031-12-31", group: "month" };
    expect((await cust({ ...q, venueId: w.B.id })).data.totals).toEqual({
      newCustomers: 1,
      returningCustomers: 0,
    });
    expect((await cust({ ...q, venueId: w.A.id })).data.totals).toEqual({
      newCustomers: 0,
      returningCustomers: 1,
    });
    expect((await cust({ ...q, sportId: sport2.id })).data.totals).toEqual({
      newCustomers: 1,
      returningCustomers: 0,
    });
    // không lọc: khách có đơn trước kỳ ở cụm A nên là quay lại
    expect((await cust(q)).data.totals).toEqual({ newCustomers: 0, returningCustomers: 1 });
  });
});

describe("TC-1178: ngày đầu điểm trong SQL = buckets()[i].from", () => {
  it.each(["day", "week", "month"] as AnalyticsGroup[])(
    "độ chia %s (tuần vắt năm, tháng cắt ngang kỳ)",
    async (group) => {
      const from = "2026-12-20";
      const to = "2027-02-10"; // 53 ngày
      const stamps: [string, string][] = [
        ["2026-12-20", "00:00"],
        ["2026-12-27", "23:30"], // Chủ Nhật
        ["2026-12-28", "00:30"], // Thứ Hai
        ["2026-12-31", "23:30"],
        ["2027-01-01", "00:30"],
        ["2027-01-03", "23:30"],
        ["2027-01-04", "06:00"],
        ["2027-01-31", "23:30"],
        ["2027-02-01", "00:30"],
        ["2027-02-10", "23:30"],
      ];
      const rows = [];
      for (const [date, time] of stamps) {
        const c = await createCustomer(); // mỗi khách một đơn → luôn là khách mới của điểm chứa đơn
        rows.push(play(c.user.id, w.A1.id, date, { time }));
      }
      await insertBookings(rows);
      const { data } = await cust({ from, to, group, venueId: w.A.id });
      const expected = buckets(from, to, group).map(
        (b) => stamps.filter(([d]) => d >= b.from && d <= b.to).length,
      );
      expect(data.points.map((p) => p.newCustomers)).toEqual(expected);
      expect(data.points.reduce((n, p) => n + p.newCustomers, 0)).toBe(stamps.length);
      expect(data.totals.newCustomers).toBe(stamps.length);
      expect(data.points.map((p) => p.from)).toEqual(buckets(from, to, group).map((b) => b.from));
    },
  );
});

describe("TC-1179: không lộ thông tin khách", () => {
  it("response chỉ có số đếm", async () => {
    await seed();
    const { data } = await cust({
      from: "2026-12-01",
      to: "2026-12-31",
      group: "week",
      venueId: w.A.id,
    });
    const text = JSON.stringify(data);
    for (const u of [X, Y, Z]) {
      expect(text).not.toContain(u.user.email);
      expect(text).not.toContain(String(u.user.id) + ",");
    }
    expect(Object.keys(data.totals).sort()).toEqual(["newCustomers", "returningCustomers"]);
    for (const p of data.points) {
      expect(Object.keys(p).sort()).toEqual(
        ["from", "key", "newCustomers", "partial", "returningCustomers", "to"].sort(),
      );
    }
  });
});

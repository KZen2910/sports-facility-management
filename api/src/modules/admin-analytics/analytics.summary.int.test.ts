import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getAnalytics,
  mkExpense,
  mkFreeMonth,
  sendExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import {
  bookingRow,
  getExport,
  insertBookings,
  spreadBookings,
} from "../../../test/exportFixtures";
import { sheetRows, loadWorkbook } from "../../../test/xlsx";
import {
  createSport,
  cleanupVenueData,
  cookieFor,
  createCourt,
  uid,
} from "../../../test/venueFixtures";
import { getRevenue } from "../admin-dashboard/dashboard.service";
import type { Prisma } from "../../generated/prisma/client";

// admin-analytics TC-1139..TC-1158, TC-1204 (A1 summary: chỉ số, chi phí, lợi nhuận, kỳ trước)

let w: DashboardWorld;
let ql: string;
let ids: number[];

const row = (
  courtId: number,
  date: string,
  o: {
    time?: string;
    minutes?: number;
    price?: number;
    status?: BookingStatus;
    userId?: number;
  } = {},
) =>
  bookingRow({
    userId: o.userId ?? w.KA.user.id,
    courtId,
    date,
    time: o.time ?? "18:00",
    ...(o.minutes === undefined ? {} : { minutes: o.minutes }),
    ...(o.price === undefined ? {} : { price: o.price }),
    ...(o.status === undefined ? {} : { status: o.status }),
  });

const cancelledBy = (r: Prisma.BookingCreateManyInput, by: CancelActor) => ({
  ...r,
  cancelledBy: by,
});

const sum = async (q: Record<string, unknown>) => {
  const res = await getAnalytics("summary", ql, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
  // Cụm tồn tại từ đầu năm để cảnh báo thiếu chi phí không phụ thuộc đồng hồ máy
  await prisma.venue.updateMany({
    where: { id: { in: ids } },
    data: { createdAt: new Date("2026-01-01T00:00:00Z") },
  });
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

describe("TC-1139: số liệu kỳ 01/11 - 30/11 (AC-01.3, BR-03)", () => {
  it("86 đơn, 12.450.000 ₫, 7.290 phút, 4 đơn huỷ (3 khách, 1 Quản lý)", async () => {
    const rows: Prisma.BookingCreateManyInput[] = [];
    for (let i = 0; i < 86; i++) {
      // 71 đơn 90 phút + 15 đơn 60 phút = 7.290 phút; 84 đơn 145.000 + 2 đơn 135.000 = 12.450.000
      rows.push(
        row(i % 2 === 0 ? w.A1.id : w.A2.id, `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, {
          time: `${String(6 + Math.floor(i / 28) * 3)}:00`,
          minutes: i < 71 ? 90 : 60,
          price: i >= 84 ? 135_000 : 145_000,
          status: i % 2 === 0 ? BookingStatus.CONFIRMED : BookingStatus.CHECKED_IN,
        }),
      );
    }
    rows.push(
      cancelledBy(
        row(w.A1.id, "2026-11-03", { status: BookingStatus.CANCELLED }),
        CancelActor.CUSTOMER,
      ),
      cancelledBy(
        row(w.A1.id, "2026-11-04", { status: BookingStatus.CANCELLED }),
        CancelActor.CUSTOMER,
      ),
      cancelledBy(
        row(w.A1.id, "2026-11-05", { status: BookingStatus.CANCELLED }),
        CancelActor.CUSTOMER,
      ),
      cancelledBy(
        row(w.A1.id, "2026-11-06", { status: BookingStatus.CANCELLED }),
        CancelActor.ADMIN,
      ),
    );
    await insertBookings(rows);
    const d = await sum({ from: "2026-11-01", to: "2026-11-30", venueId: w.A.id });
    expect(d.revenue.value).toBe("12450000");
    expect(d.bookings.value).toBe(86);
    expect(d.soldMinutes.value).toBe(7290);
    expect(d.averageOrder.value).toBe("144767");
    expect(d.days).toBe(30);
    expect(d.cancellation).toMatchObject({
      cancelled: 4,
      base: 90,
      byCustomer: 3,
      byAdmin: 1,
      rate: 4,
    });
  });
});

describe("TC-1140: khớp /admin (getRevenue) cùng cụm, cùng tháng (BR-02)", () => {
  it("PENDING, CANCELLED không tính; sân và cụm ngừng vẫn tính; dùng totalPrice đã lưu", async () => {
    await insertBookings([
      row(w.A1.id, "2026-12-02", { price: 100_000 }),
      row(w.A2.id, "2026-12-03", { price: 150_000, status: BookingStatus.CHECKED_IN }),
      row(w.A3.id, "2026-12-04", { price: 80_000 }), // sân ngừng
      row(w.A1.id, "2026-12-05", { status: BookingStatus.PENDING }),
      row(w.A1.id, "2026-12-06", { status: BookingStatus.CANCELLED }),
      row(w.A1.id, "2026-12-20", { price: 70_000 }), // chưa diễn ra, vẫn tính
      row(w.X1.id, "2026-12-07", { price: 60_000 }), // cụm ngừng
    ]);
    // Đổi bảng giá sau khi đặt không đổi số
    await prisma.priceRule.updateMany({
      where: { courtId: w.A1.id },
      data: { pricePerHour: 999_999 },
    });
    for (const venueId of [w.A.id, w.X.id]) {
      const dash = await getRevenue({ venueId }, NOW_A);
      const month = dash.data.periods.find((p) => p.key === "month");
      const a1 = await sum({ from: "2026-12-01", to: "2026-12-31", venueId });
      expect(a1.revenue.value).toBe(month?.amount);
      expect(a1.bookings.value).toBe(month?.count);
    }
    const a = await sum({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(a.revenue.value).toBe("400000");
    expect(a.bookings.value).toBe(4);
  });
});

describe("TC-1141: khớp file /exports/bookings (BR-02, AC-06.2)", () => {
  it("dòng Tổng của sheet doanh thu theo ngày, cụm và môn = A1", async () => {
    await insertBookings(spreadBookings(w.KA.user.id, [w.A1.id, w.A2.id], "2026-12-01", 10, 3));
    const q = { from: "2026-12-01", to: "2026-12-10", venueId: w.A.id };
    const file = await getExport(ql, q);
    expect(file.status).toBe(200);
    const wb = await loadWorkbook(file.body as Buffer);
    const total = (name: string) => sheetRows(wb, name).at(-1) ?? [];
    const daily = total("Doanh thu theo ngày");
    const a1 = await sum(q);
    expect(daily[3]).toBe(Number(a1.revenue.value));
    expect(daily[2]).toBe(a1.bookings.value);
    expect(total("Doanh thu theo cụm")[3]).toBe(Number(a1.revenue.value));
    expect(total("Doanh thu theo môn")[1]).toBe(a1.bookings.value);
    expect(total("Doanh thu theo môn")[2]).toBe(Number(a1.revenue.value));
  });
});

describe("TC-1142: A1 = Σ A2 = A3 = Σ cụm = Σ môn = Σ sân (BR-08, AC-02.2)", () => {
  it("cùng kỳ và bộ lọc", async () => {
    await insertBookings(
      spreadBookings(w.KA.user.id, [w.A1.id, w.A2.id, w.A3.id], "2026-12-01", 20, 3),
    );
    for (const filter of [{ venueId: w.A.id }, { sportId: w.sport.id }]) {
      const q = { from: "2026-12-01", to: "2026-12-31", ...filter };
      const [s, t, b] = [
        (await getAnalytics("summary", ql, q)).body.data,
        (await getAnalytics("timeseries", ql, { ...q, group: "week" })).body.data,
        (await getAnalytics("breakdown", ql, q)).body.data,
      ];
      expect(t.totals.revenue).toBe(s.revenue.value);
      expect(t.totals.count).toBe(s.bookings.value);
      expect(t.totals.minutes).toBe(s.soldMinutes.value);
      expect(b.total).toBe(s.revenue.value);
      const add = (xs: { amount: string }[]) =>
        xs.reduce((n, x) => n + BigInt(x.amount), 0n).toString();
      expect(add(b.venues)).toBe(s.revenue.value);
      expect(add(b.sports)).toBe(s.revenue.value);
      expect(add([...b.courts, ...(b.otherCourts ? [b.otherCourts] : [])])).toBe(s.revenue.value);
    }
  });
});

describe("TC-1143: ranh giới ngày giờ VN (BR-04)", () => {
  it("23:30 ngày to và 00:30 ngày from tính; 00:30 ngày to+1 và 23:30 ngày from−1 không", async () => {
    await insertBookings([
      row(w.A1.id, "2026-12-07", { time: "23:30", minutes: 30, price: 1_000 }),
      row(w.A1.id, "2026-12-08", { time: "00:30", minutes: 30, price: 2_000 }),
      row(w.A1.id, "2026-12-01", { time: "00:30", minutes: 30, price: 4_000 }),
      row(w.A1.id, "2026-11-30", { time: "23:30", minutes: 30, price: 8_000 }),
    ]);
    const d = await sum({ from: "2026-12-01", to: "2026-12-07", venueId: w.A.id });
    expect(d.revenue.value).toBe("5000");
    expect(d.bookings.value).toBe(2);
  });
});

describe("TC-1144: kỳ không có đơn (AC-01.6)", () => {
  it("0, null, không chia cho 0", async () => {
    const d = await sum({ from: "2026-12-01", to: "2026-12-07", venueId: w.A.id });
    expect(d.revenue.value).toBe("0");
    expect(d.bookings.value).toBe(0);
    expect(d.averageOrder.value).toBeNull();
    expect(d.cancellation.rate).toBeNull();
    expect(d.margin.rate).toBeNull();
  });
});

describe("TC-1145, TC-1146: lọc cụm AND môn (AC-03.1, AC-03.4)", () => {
  it("chỉ tính sân con thuộc cụm VÀ môn; cụm không có sân con của môn → 0", async () => {
    const sport2 = await createSport({ name: `QA Cầu lông ${uid()}` });
    const A4 = await createCourt(w.A.id, sport2.id, { name: "Sân 4" });
    await insertBookings([
      row(w.A1.id, "2026-12-02", { price: 100_000 }),
      row(A4.id, "2026-12-02", { price: 20_000, time: "10:00" }),
      row(w.B1.id, "2026-12-02", { price: 5_000 }),
    ]);
    const base = { from: "2026-12-01", to: "2026-12-07" };
    expect((await sum({ ...base, venueId: w.A.id })).revenue.value).toBe("120000");
    expect((await sum({ ...base, venueId: w.A.id, sportId: w.sport.id })).revenue.value).toBe(
      "100000",
    );
    expect((await sum({ ...base, venueId: w.A.id, sportId: sport2.id })).revenue.value).toBe(
      "20000",
    );
    expect((await sum({ ...base, sportId: w.sport.id })).revenue.value).toBe("105000");
    const none = await sum({ ...base, venueId: w.B.id, sportId: sport2.id });
    expect(none.revenue.value).toBe("0");
    expect(none.bookings.value).toBe(0);
    expect(none.cancellation.cancelled).toBe(0);
    const noCourts = await sum({ ...base, venueId: w.E.id });
    expect(noCourts.revenue.value).toBe("0");
    await prisma.court.delete({ where: { id: A4.id } }).catch(() => undefined);
  });
});

describe("TC-1147: chi phí phân bổ theo ngày (AC-04.1)", () => {
  it("cụm A: 30.000.000 (11/2026), 31.000.000 (12/2026); kỳ 14/12–20/12 doanh thu 12.000.000", async () => {
    await mkExpense({
      venueId: w.A.id,
      month: "2026-11",
      amount: 30_000_000,
      userId: w.QL.user.id,
    });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 31_000_000,
      userId: w.QL.user.id,
    });
    await insertBookings([
      row(w.A1.id, "2026-12-15", { price: 4_000_000 }),
      row(w.A1.id, "2026-12-16", { price: 4_000_000 }),
      row(w.A1.id, "2026-12-17", { price: 4_000_000 }),
    ]);
    const d = await sum({ from: "2026-12-14", to: "2026-12-20", venueId: w.A.id });
    expect(d.cost.value).toBe("7000000");
    expect(d.profit.value).toBe("5000000");
    expect(d.margin.rate).toBe(42);
  });
});

describe("TC-1148: kỳ trọn tháng = đúng số đã nhập (AC-04.2, BR-12)", () => {
  it("không lọc cụm: Σ mọi cụm (kể cả cụm ngừng); lọc cụm A: chỉ cụm A", async () => {
    const uidU = w.QL.user.id;
    await mkExpense({ venueId: w.A.id, month: "2026-11", amount: 30_000_001, userId: uidU });
    await mkExpense({ venueId: w.B.id, month: "2026-11", amount: 7_000_003, userId: uidU });
    await mkExpense({ venueId: w.X.id, month: "2026-11", amount: 1_234_567, userId: uidU });
    const ours = [w.A.id, w.B.id, w.X.id, w.E.id];
    const others = await prisma.venueExpense.aggregate({
      where: { venueId: { notIn: ours }, month: new Date("2026-11-01T00:00:00Z") },
      _sum: { amount: true },
    });
    const expected =
      30_000_001n + 7_000_003n + 1_234_567n + BigInt(others._sum.amount?.toFixed(0) ?? "0");
    expect((await sum({ from: "2026-11-01", to: "2026-11-30" })).cost.value).toBe(
      expected.toString(),
    );
    expect((await sum({ from: "2026-11-01", to: "2026-11-30", venueId: w.A.id })).cost.value).toBe(
      "30000001",
    );
  });
});

describe("TC-1149: lỗ (AC-04.3)", () => {
  it("doanh thu 3.200.000, chi phí 7.000.000 → lợi nhuận âm, biên −119; doanh thu 0 → biên null", async () => {
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 31_000_000,
      userId: w.QL.user.id,
    });
    await insertBookings([row(w.A1.id, "2026-12-15", { price: 3_200_000 })]);
    const d = await sum({ from: "2026-12-14", to: "2026-12-20", venueId: w.A.id });
    expect(d.profit.value).toBe("-3800000");
    expect(d.margin.rate).toBe(-119);
    const e = await sum({ from: "2026-12-21", to: "2026-12-27", venueId: w.A.id });
    expect(e.profit.value).toBe("-7000000");
    expect(e.margin.rate).toBeNull();
  });
});

describe("TC-1150: lọc môn ẩn chi phí (BR-12)", () => {
  it.each([{ sportId: true }, { sportId: true, venueId: true }])("%j", async (f) => {
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000_000, userId: w.QL.user.id });
    await insertBookings([row(w.A1.id, "2026-12-02", { price: 100_000 })]);
    const d = await sum({
      from: "2026-12-01",
      to: "2026-12-07",
      sportId: w.sport.id,
      ...(f.venueId ? { venueId: w.A.id } : {}),
    });
    expect(d.cost).toBeNull();
    expect(d.profit).toBeNull();
    expect(d.margin).toBeNull();
    expect(d.revenue.value).toBe("100000");
    expect(d.bookings.value).toBe(1);
  });
});

describe("TC-1151: kỳ trước và so sánh (AC-04.4, BR-11)", () => {
  it("tháng này, 30 ngày, năm nay", async () => {
    const q = { venueId: w.A.id };
    expect((await sum({ ...q, from: "2026-12-01", to: "2026-12-31" })).previous).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect((await sum({ ...q, from: "2026-11-15", to: "2026-12-14" })).previous).toEqual({
      from: "2026-10-16",
      to: "2026-11-14",
    });
    expect((await sum({ ...q, from: "2026-01-01", to: "2026-12-31" })).previous).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
  });
  it("mỗi chỉ số có previous, direction, changePercent; lợi nhuận so bằng tiền; tỷ lệ so bằng điểm %", async () => {
    await mkExpense({ venueId: w.A.id, month: "2026-11", amount: 3_000_000, userId: w.QL.user.id });
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 3_100_000, userId: w.QL.user.id });
    await insertBookings([
      row(w.A1.id, "2026-11-10", { price: 1_000_000 }),
      row(w.A1.id, "2026-11-11", { price: 1_000_000, status: BookingStatus.CANCELLED }),
      row(w.A1.id, "2026-12-10", { price: 1_120_000 }),
      row(w.A1.id, "2026-12-11", { price: 500_000 }),
    ]);
    const d = await sum({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(d.revenue).toMatchObject({
      value: "1620000",
      previous: "1000000",
      direction: "up",
      changePercent: 62,
    });
    expect(d.bookings).toMatchObject({
      value: 2,
      previous: 1,
      direction: "up",
      changePercent: 100,
    });
    expect(d.cost).toMatchObject({
      value: "3100000",
      previous: "3000000",
      direction: "up",
      changePercent: 3,
    });
    expect(d.profit).toMatchObject({ value: "-1480000", previous: "-2000000", diff: "520000" });
    expect(d.cancellation).toMatchObject({ rate: 0, previousRate: 50, diffPoints: -50 });
    expect(d.margin.diffPoints).toBe(d.margin.rate - d.margin.previousRate);
  });
});

describe("TC-1152: không có kỳ trước, kỳ trước 0 ₫", () => {
  it("kỳ 2000 → previous null, các trường so sánh null", async () => {
    const d = await sum({ from: "2000-01-01", to: "2000-12-31", venueId: w.A.id });
    expect(d.previous).toBeNull();
    expect(d.revenue).toMatchObject({ previous: null, direction: null, changePercent: null });
    expect(d.cost.previous).toBeNull();
    expect(d.profit).toMatchObject({ previous: null, diff: null });
    expect(d.cancellation).toMatchObject({ previousRate: null, diffPoints: null });
  });
  it("kỳ trước 0 ₫ và kỳ này > 0 → changePercent null, direction up", async () => {
    await insertBookings([row(w.A1.id, "2026-12-10", { price: 100_000 })]);
    const d = await sum({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(d.revenue).toMatchObject({ previous: "0", direction: "up", changePercent: null });
  });
});

describe("TC-1153, TC-1154: chưa nhập chi phí (AC-04.5, BR-13)", () => {
  it("cụm B tháng 11 chưa nhập → warning; tháng 12 → info; chi phí tính 0", async () => {
    await mkExpense({ venueId: w.A.id, month: "2026-11", amount: 1_000, userId: w.QL.user.id });
    const d = await sum({ from: "2026-11-01", to: "2026-12-14", venueId: w.B.id });
    expect(d.cost.notices).toEqual([
      { venueId: w.B.id, venueName: w.B.name, month: "2026-11", level: "warning" },
      { venueId: w.B.id, venueName: w.B.name, month: "2026-12", level: "info" },
    ]);
    expect(d.cost.value).toBe("0");
  });
  it("đánh dấu không có chi phí, tháng tương lai, cụm ngừng không doanh thu", async () => {
    await mkFreeMonth(w.B.id, "2026-11", w.QL.user.id);
    const d = await sum({ from: "2026-11-01", to: "2027-01-31", venueId: w.B.id });
    expect(
      d.cost.notices.map((n: { month: string; level: string }) => `${n.month}:${n.level}`),
    ).toEqual(["2026-12:info"]);
    const x = await sum({ from: "2026-11-01", to: "2026-12-14", venueId: w.X.id });
    expect(x.cost.notices).toEqual([]);
    await insertBookings([row(w.X1.id, "2026-11-05", { price: 10_000 })]);
    const x2 = await sum({ from: "2026-11-01", to: "2026-12-14", venueId: w.X.id });
    expect(x2.cost.notices).toEqual([
      { venueId: w.X.id, venueName: w.X.name, month: "2026-11", level: "warning" },
    ]);
  });
});

describe("TC-1155: tỷ lệ huỷ theo ngày chơi (BR-03)", () => {
  it("đơn huỷ sau kỳ nhưng chơi trong kỳ tính; PENDING không vào mẫu số; mẫu 0 → null", async () => {
    await insertBookings([
      cancelledBy(
        row(w.A1.id, "2026-12-02", { status: BookingStatus.CANCELLED }),
        CancelActor.CUSTOMER,
      ),
      {
        ...cancelledBy(
          row(w.A1.id, "2026-11-20", { status: BookingStatus.CANCELLED }),
          CancelActor.ADMIN,
        ),
        cancelledAt: new Date("2026-12-03T00:00:00Z"),
      },
      row(w.A1.id, "2026-12-03"),
      row(w.A1.id, "2026-12-04"),
      row(w.A1.id, "2026-12-05", { status: BookingStatus.PENDING }),
    ]);
    const d = await sum({ from: "2026-12-01", to: "2026-12-07", venueId: w.A.id });
    expect(d.cancellation).toMatchObject({
      cancelled: 1,
      base: 3,
      rate: 33,
      byCustomer: 1,
      byAdmin: 0,
    });
    const e = await sum({ from: "2026-12-08", to: "2026-12-14", venueId: w.A.id });
    expect(e.cancellation.rate).toBeNull();
  });
});

describe("TC-1156: includesFuture (AC-01.4)", () => {
  it("kỳ có ngày chưa tới → true; kỳ quá khứ → false; đơn chưa diễn ra vẫn tính", async () => {
    await insertBookings([row(w.A1.id, "2026-12-18", { price: 50_000 })]);
    const f = await sum({ from: "2026-12-14", to: "2026-12-20", venueId: w.A.id });
    expect(f.includesFuture).toBe(true);
    expect(f.revenue.value).toBe("50000");
    expect(
      (await sum({ from: "2026-12-01", to: "2026-12-13", venueId: w.A.id })).includesFuture,
    ).toBe(false);
    expect(
      (await sum({ from: "2026-12-01", to: "2026-12-14", venueId: w.A.id })).includesFuture,
    ).toBe(false);
  });
});

describe("TC-1157: số tiền lớn trả chuỗi chính xác", () => {
  it("nhiều đơn 999.999.999.999 ₫ và khoản chi 10 tỷ", async () => {
    const big = 999_999_999_999;
    const rows = Array.from({ length: 12 }, (_, i) =>
      row(w.A1.id, `2026-12-${String(i + 1).padStart(2, "0")}`, { price: big }),
    );
    await insertBookings(rows);
    for (let i = 0; i < 12; i++) {
      await mkExpense({
        venueId: w.A.id,
        month: "2026-12",
        amount: 10_000_000_000,
        userId: w.QL.user.id,
      });
    }
    const d = await sum({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(d.revenue.value).toBe((BigInt(big) * 12n).toString());
    expect(d.cost.value).toBe("120000000000");
    expect(d.profit.value).toBe((BigInt(big) * 12n - 120_000_000_000n).toString());
    expect(typeof d.bookings.value).toBe("number");
    expect(typeof d.soldMinutes.value).toBe("number");
  });
});

describe("TC-1158: chi phí theo danh mục (AC-02.5, ADR-0032)", () => {
  it("Σ danh mục = chi phí kỳ; trọn tháng đúng số đã nhập; sắp giảm dần; bỏ danh mục 0", async () => {
    const u = w.QL.user.id;
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "RENT",
      amount: 15_000_000,
      userId: u,
    });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "ELECTRICITY",
      amount: 4_500_001,
      userId: u,
    });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "ELECTRICITY",
      amount: 3_000_000,
      userId: u,
    });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "WATER",
      amount: 777_777,
      userId: u,
    });
    const full = await sum({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(full.cost.byCategory).toEqual([
      { category: "RENT", amount: "15000000" },
      { category: "ELECTRICITY", amount: "7500001" },
      { category: "WATER", amount: "777777" },
    ]);
    const part = await sum({ from: "2026-12-10", to: "2026-12-20", venueId: w.A.id });
    const total = part.cost.byCategory.reduce(
      (n: bigint, c: { amount: string }) => n + BigInt(c.amount),
      0n,
    );
    expect(total.toString()).toBe(part.cost.value);
    const amounts = part.cost.byCategory.map((c: { amount: string }) => BigInt(c.amount));
    expect(amounts).toEqual([...amounts].sort((a, b) => (b > a ? 1 : b < a ? -1 : 0)));
  });
});

describe("TC-1204: thêm / sửa / xoá khoản chi phản ánh ngay ở A1 (AC-05.2)", () => {
  it("chi phí, lợi nhuận, byCategory đổi đúng bằng số vừa thêm", async () => {
    const q = { from: "2026-12-01", to: "2026-12-31", venueId: w.A.id };
    expect((await sum(q)).cost.value).toBe("0");
    const created = await sendExpense("post", "", ql, {
      body: {
        month: "2026-12",
        venueId: w.A.id,
        category: "ELECTRICITY",
        amount: "4500000",
        note: "EVN",
      },
    });
    expect(created.status).toBe(201);
    let d = await sum(q);
    expect(d.cost.value).toBe("4500000");
    expect(d.profit.value).toBe("-4500000");
    expect(d.cost.byCategory).toEqual([{ category: "ELECTRICITY", amount: "4500000" }]);
    const put = await sendExpense("put", `/${created.body.data.id}`, ql, {
      body: { version: 1, category: "ELECTRICITY", amount: "4800000", note: "EVN" },
    });
    expect(put.status).toBe(200);
    d = await sum(q);
    expect(d.cost.value).toBe("4800000");
    const del = await sendExpense("delete", `/${created.body.data.id}`, ql, {
      query: { version: 2 },
    });
    expect(del.status).toBe(204);
    expect((await sum(q)).cost.value).toBe("0");
  });
});

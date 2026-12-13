import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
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

// admin-dashboard TC-001..TC-017: GET /api/admin/dashboard/revenue (US-01, BR-02..BR-04, design 2.3)

let w: DashboardWorld;
const { CONFIRMED: C, CHECKED_IN: I, CANCELLED: X, PENDING: P } = BookingStatus;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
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

type Body = { data: { venueId: number | null; periods: RevenuePeriodBody[] }; meta: unknown };

const rv = async (query: Record<string, unknown> = {}): Promise<Body> => {
  // Ký cookie theo giờ đã giả (năm 2028 / 2031: cookie ký lúc beforeAll đã hết hạn)
  const res = await getDash("revenue", await cookieFor(w.QL.user), query);
  expect(res.status).toBe(200);
  expect(res.headers["cache-control"]).toBe("no-store");
  return res.body as Body;
};
const rvA = () => rv({ venueId: w.A.id });

// Đơn nhanh trên A1 (giá khác nhau để nhận ra đơn nào được cộng)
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

const amounts = (b: Body) =>
  Object.fromEntries(
    b.data.periods.flatMap((p) => [
      [p.key, p.amount],
      [`prev_${p.key}`, p.previous.amount],
    ]),
  );

describe("admin-dashboard TC-001: ví dụ AC-01.1 (750.000 ₫ / 2 đơn)", () => {
  it("C 300.000 + I 450.000, bỏ X 200.000; đúng thứ tự, kỳ, meta", async () => {
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-26", "18:00"),
      minutes: 90,
      price: 300_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-26", "07:00"),
      status: I,
      price: 450_000,
    });
    await at("2026-11-26", "09:00", 200_000, X);

    const b = await rvA();
    expect(b.data.venueId).toBe(w.A.id);
    expect(b.meta).toEqual({ serverTime: "2026-11-26T03:00:00.000Z" });
    expect(b.data.periods.map((p) => p.key)).toEqual(["today", "week", "month"]);
    const today = periodOf(b, "today");
    expect(today).toMatchObject({
      from: "2026-11-26",
      to: "2026-11-26",
      amount: "750000",
      count: 2,
      previous: { from: "2026-11-25", to: "2026-11-25", amount: "0", count: 0 },
    });
    expect(periodOf(b, "week")).toMatchObject({
      from: "2026-11-23",
      to: "2026-11-29",
      amount: "750000",
      count: 2,
      previous: { from: "2026-11-16", to: "2026-11-22" },
    });
    expect(periodOf(b, "month")).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-30",
      amount: "750000",
      count: 2,
      previous: { from: "2026-10-01", to: "2026-10-31" },
    });
    expect(Object.keys(today).sort()).toEqual(
      [
        "amount",
        "changePercent",
        "count",
        "direction",
        "from",
        "key",
        "previous",
        "series",
        "to",
      ].sort(),
    );
  });
});

describe("admin-dashboard TC-002: trọn kỳ, gồm đơn tương lai", () => {
  it("hôm nay 20:00, 28/11, CN 29/11 23:00–24:00, Thứ Hai 30/11, 01/12 00:00", async () => {
    await at("2026-11-26", "20:00", 1_000); // sau N0
    await at("2026-11-28", "18:00", 20_000);
    await mkB({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-29", "23:00"),
      endAt: vn("2026-11-29", "24:00"),
      price: 300_000,
    });
    await at("2026-11-30", "18:00", 4_000_000);
    await at("2026-12-01", "00:00", 50_000_000);

    const b = await rv({ venueId: w.A.id });
    expect(periodOf(b, "today").amount).toBe("1000");
    expect(periodOf(b, "week").amount).toBe("21000"); // B1 không thuộc A
    const all = await rv({ venueId: w.B.id });
    expect(periodOf(all, "week").amount).toBe("300000");
    expect(periodOf(b, "month").amount).toBe("4021000");
    expect(periodOf(b, "month").count).toBe(3);
  });
});

describe("admin-dashboard TC-003: chỉ CONFIRMED + CHECKED_IN", () => {
  it("P 100.000, C 200.000, I 400.000, X 800.000 → 600.000 / 2 đơn ở cả 3 kỳ", async () => {
    await at("2026-11-26", "15:00", 100_000, P);
    await at("2026-11-26", "15:00", 200_000, C, w.A2.id);
    await at("2026-11-26", "15:00", 400_000, I, w.A3.id);
    await at("2026-11-26", "15:00", 800_000, X);
    const b = await rvA();
    for (const key of ["today", "week", "month"]) {
      expect(periodOf(b, key)).toMatchObject({ amount: "600000", count: 2 });
    }
  });
});

describe("admin-dashboard TC-004: biên ngày VN theo start_at", () => {
  it("23:00 VN 25/11 → hôm qua; 00:00 VN 26/11 → hôm nay; tạo hôm qua chơi hôm nay → hôm nay", async () => {
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-11-25T16:00:00.000Z"),
      endAt: new Date("2026-11-25T17:00:00.000Z"),
      price: 1_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: new Date("2026-11-25T16:59:59.999Z"),
      endAt: new Date("2026-11-25T17:00:00.000Z"),
      price: 2_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-11-25T17:00:00.000Z"),
      price: 30_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-26", "15:00"),
      createdAt: vn("2026-11-25", "12:00"),
      price: 400_000,
    });
    const today = periodOf(await rvA(), "today");
    expect(today.amount).toBe("430000");
    expect(today.count).toBe(2);
    expect(today.previous).toMatchObject({ amount: "3000", count: 2 });
  });
});

describe("admin-dashboard TC-005: Chủ Nhật → Thứ Hai", () => {
  it("CN 22/11 23:00 → tuần trước; Thứ Hai 23/11 00:00 → tuần này; 16/11 → tuần trước; 15/11 → không tuần nào", async () => {
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-11-22T16:00:00.000Z"),
      price: 1_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-11-22T17:00:00.000Z"),
      price: 20_000,
    });
    await at("2026-11-16", "06:30", 300_000);
    await at("2026-11-15", "23:00", 4_000_000);
    const b = await rvA();
    const week = periodOf(b, "week");
    expect(week.amount).toBe("20000");
    expect(week.previous).toMatchObject({
      from: "2026-11-16",
      to: "2026-11-22",
      amount: "301000",
      count: 2,
    });
    expect(periodOf(b, "month").amount).toBe("4321000");
  });
});

describe("admin-dashboard TC-006: tháng, tháng trước khác số ngày", () => {
  it("01/11 00:00 → tháng này; 31/10 23:00 và 01/10 06:00 → tháng trước; 30/09 23:00 không tính", async () => {
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-10-31T17:00:00.000Z"),
      price: 1_000,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: new Date("2026-10-31T16:00:00.000Z"),
      price: 20_000,
    });
    await at("2026-10-01", "06:00", 300_000);
    await at("2026-09-30", "23:00", 4_000_000);
    const month = periodOf(await rvA(), "month");
    expect(month.amount).toBe("1000");
    expect(month.previous).toMatchObject({
      from: "2026-10-01",
      to: "2026-10-31",
      amount: "320000",
      count: 2,
    });
  });
});

describe("admin-dashboard TC-007: tuần vắt hai tháng (quét tới max(to))", () => {
  it("now = Thứ Hai 30/11 10:00: tuần 30/11 – 06/12 gồm 03/12, 06/12 23:00; không 07/12", async () => {
    vi.setSystemTime(new Date("2026-11-30T03:00:00.000Z"));
    await at("2026-12-03", "18:00", 1_000);
    await at("2026-12-06", "23:00", 20_000);
    await at("2026-12-07", "00:00", 300_000);
    await at("2026-11-30", "18:00", 4_000_000);
    const b = await rvA();
    const week = periodOf(b, "week");
    expect([week.from, week.to]).toEqual(["2026-11-30", "2026-12-06"]);
    expect(week.amount).toBe("4021000");
    expect(periodOf(b, "month").amount).toBe("4000000");
    expect(periodOf(b, "today").amount).toBe("4000000");
  });
});

describe("admin-dashboard TC-008: giao năm", () => {
  it("now = 01/01/2027 08:00 VN: mỗi đơn rơi đúng kỳ", async () => {
    vi.setSystemTime(vn("2027-01-01", "08:00"));
    await at("2026-12-31", "20:00", 1);
    await at("2026-12-28", "18:00", 20);
    await at("2026-12-27", "18:00", 300);
    await at("2026-12-01", "18:00", 4_000);
    await at("2027-01-01", "07:00", 50_000);
    const b = await rvA();
    expect(periodOf(b, "today")).toMatchObject({
      from: "2027-01-01",
      amount: "50000",
      previous: { from: "2026-12-31", amount: "1" },
    });
    expect(periodOf(b, "week")).toMatchObject({
      from: "2026-12-28",
      to: "2027-01-03",
      amount: "50021",
      previous: { from: "2026-12-21", to: "2026-12-27", amount: "300" },
    });
    expect(periodOf(b, "month")).toMatchObject({
      from: "2027-01-01",
      to: "2027-01-31",
      amount: "50000",
      previous: { from: "2026-12-01", to: "2026-12-31", amount: "4321" },
    });
  });
});

describe("admin-dashboard TC-009: tháng 2 năm nhuận (DB)", () => {
  it("now = 29/02/2028 23:59:59.999 VN: đơn 29/02 23:00 thuộc hôm nay và tháng 2", async () => {
    vi.setSystemTime(vn("2028-02-29", "23:59:59.999"));
    await at("2028-02-29", "23:00", 7_000);
    await at("2028-01-31", "18:00", 100);
    const b = await rvA();
    expect(periodOf(b, "today")).toMatchObject({ from: "2028-02-29", amount: "7000" });
    expect(periodOf(b, "month")).toMatchObject({
      from: "2028-02-01",
      to: "2028-02-29",
      amount: "7000",
      previous: { from: "2028-01-01", to: "2028-01-31", amount: "100" },
    });
  });
});

describe("admin-dashboard TC-011: so sánh kỳ trước", () => {
  it("hôm nay +25%, tuần −5%, tháng trước 0 → changePercent null", async () => {
    // hôm qua 600.000 / hôm nay 750.000
    await at("2026-11-25", "18:00", 600_000);
    await at("2026-11-26", "18:00", 750_000);
    // tuần trước 2.000.000 / tuần này 1.900.000 (gồm 600.000 + 750.000 + 550.000)
    await at("2026-11-17", "18:00", 2_000_000);
    await at("2026-11-28", "18:00", 550_000);
    // tháng trước 0
    const b = await rvA();
    expect(periodOf(b, "today")).toMatchObject({
      direction: "up",
      changePercent: 25,
      previous: { amount: "600000", count: 1 },
    });
    expect(periodOf(b, "week")).toMatchObject({
      amount: "1900000",
      direction: "down",
      changePercent: -5,
    });
    expect(periodOf(b, "month")).toMatchObject({
      amount: "3900000",
      direction: "up",
      changePercent: null,
      previous: { amount: "0", count: 0 },
    });
  });
});

describe("admin-dashboard TC-013: Decimal lớn", () => {
  it('10 đơn × 999.999.999.999 → "9999999999990"', async () => {
    const big = await w.venue("Decimal lớn");
    const courts = [];
    for (let k = 0; k < 10; k++) courts.push(await w.court(big.id, `Sân ${k + 1}`));
    for (const c of courts) {
      await mkB({
        userId: w.KA.user.id,
        courtId: c.id,
        startAt: vn("2026-11-26", "18:00"),
        price: "999999999999",
      });
    }
    const b = await rv({ venueId: big.id });
    const today = periodOf(b, "today");
    expect(today.amount).toBe("9999999999990");
    expect(today.amount).toMatch(/^\d+$/);
    expect(today.count).toBe(10);
    expect(periodOf(b, "month").amount).toBe("9999999999990");
  });
});

describe("admin-dashboard TC-014: rỗng", () => {
  it("cụm E (không sân con) → mọi kỳ 0, same, null", async () => {
    const b = await rv({ venueId: w.E.id });
    for (const p of b.data.periods) {
      expect(p).toMatchObject({
        amount: "0",
        count: 0,
        previous: { amount: "0", count: 0 },
        direction: "same",
        changePercent: null,
      });
    }
  });

  it("cụm A không có đơn ở năm 2031 → 0", async () => {
    vi.setSystemTime(vn("2031-06-11", "10:00"));
    const b = await rvA();
    expect(b.data.periods.map((p) => [p.amount, p.count, p.direction])).toEqual([
      ["0", 0, "same"],
      ["0", 0, "same"],
      ["0", 0, "same"],
    ]);
  });
});

describe("admin-dashboard TC-015, TC-016: lọc cụm; sân / cụm ngừng vẫn tính", () => {
  it("A gồm A3; X gồm X1; B riêng; không lọc tăng đúng tổng (tính hiệu)", async () => {
    vi.setSystemTime(vn("2031-03-12", "10:00"));
    const before = amounts(await rv());
    await at("2031-03-12", "18:00", 300_000, C, w.A1.id);
    await at("2031-03-12", "19:00", 7_000, C, w.A3.id);
    await at("2031-03-12", "18:00", 500_000, C, w.B1.id);
    await at("2031-03-12", "18:00", 90_000, C, w.X1.id);
    // kỳ trước cũng lọc cụm
    await at("2031-03-11", "18:00", 1_000, C, w.B1.id);

    expect(amounts(await rv({ venueId: w.A.id }))).toMatchObject({
      today: "307000",
      prev_today: "0",
    });
    expect(amounts(await rv({ venueId: w.B.id }))).toMatchObject({
      today: "500000",
      prev_today: "1000",
    });
    expect(amounts(await rv({ venueId: w.X.id }))).toMatchObject({ today: "90000" });
    const after = amounts(await rv());
    const diff = (k: string) => (BigInt(after[k]!) - BigInt(before[k]!)).toString();
    expect(diff("today")).toBe("897000");
    expect(diff("prev_today")).toBe("1000");
    expect(diff("month")).toBe("898000");
  });
});

describe("admin-dashboard TC-017: số tiền đã lưu, không tính lại theo bảng giá", () => {
  it("đổi bảng giá sau khi đặt → amount không đổi", async () => {
    await at("2026-11-26", "18:00", 123_000);
    expect(periodOf(await rvA(), "today").amount).toBe("123000");
    await prisma.priceRule.updateMany({
      where: { courtId: w.A1.id },
      data: { pricePerHour: new Prisma.Decimal(999_000) },
    });
    expect(periodOf(await rvA(), "today").amount).toBe("123000");
  });
});

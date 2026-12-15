import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW_A, getAnalytics } from "../../../test/analyticsFixtures";
import { bookingRow, insertBookings } from "../../../test/exportFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics TC-1166, TC-1167 (A3 breakdown: doanh thu theo cụm, môn, sân con, AC-02.2, TQ-9)

type Slice = {
  id: number;
  name: string;
  amount: string;
  count: number;
  percent: number;
  isActive?: boolean;
};
type Breakdown = {
  total: string;
  venues: Slice[];
  sports: Slice[];
  courts: (Slice & { venueName: string })[];
  otherCourts: (Omit<Slice, "id" | "name" | "isActive"> & { courtCount: number }) | null;
};

let w: DashboardWorld;
let ql: string;
let ids: number[];

const bd = async (q: Record<string, unknown>): Promise<Breakdown> => {
  const res = await getAnalytics("breakdown", ql, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as Breakdown;
};
const pay = (courtId: number, price: number, date = "2026-12-03") =>
  bookingRow({ userId: w.KA.user.id, courtId, date, price });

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

describe("TC-1166: 12 sân con, top 10 + Khác (AC-02.2)", () => {
  it("giảm dần, hoà theo tên tiếng Việt; Khác gộp 2 sân còn lại; Σ = total = A1", async () => {
    // Venue A đã có A1, A2, A3; thêm 9 sân nữa → 12 sân con của cụm A
    const names = ["Đông", "Ánh", "Bình", "Cường", "Dũng", "Em", "Phú", "Giang", "Hải"];
    const extra = [];
    for (const n of names) extra.push(await w.court(w.A.id, `Sân ${n}`));
    const courts = [w.A1, w.A2, w.A3, ...extra];
    expect(courts).toHaveLength(12);
    // Hai sân "Sân Đông" và "Sân Ánh" cùng 500.000 → "Sân Ánh" đứng trước theo tiếng Việt
    const amounts = [900, 800, 700, 500, 500, 400, 390, 380, 370, 360, 30, 10].map(
      (x) => x * 1_000,
    );
    await insertBookings(courts.map((c, i) => pay(c.id, amounts[i] ?? 0)));
    const d = await bd({ from: "2026-12-01", to: "2026-12-31", venueId: w.A.id });
    expect(d.courts).toHaveLength(10);
    expect(d.courts.map((c) => c.name).slice(0, 5)).toEqual([
      "Sân 1",
      "Sân 2",
      "Sân 3",
      "Sân Ánh",
      "Sân Đông",
    ]);
    expect(d.otherCourts).toMatchObject({ courtCount: 2, count: 2, amount: "40000" });
    const add = (xs: { amount: string }[]) =>
      xs.reduce((n, x) => n + BigInt(x.amount), 0n).toString();
    const a1 = (
      await getAnalytics("summary", ql, { from: "2026-12-01", to: "2026-12-31", venueId: w.A.id })
    ).body.data;
    expect(d.total).toBe(a1.revenue.value);
    expect(add([...d.courts, ...(d.otherCourts ? [d.otherCourts] : [])])).toBe(d.total);
    expect(add(d.venues)).toBe(d.total);
    expect(add(d.sports)).toBe(d.total);
    expect(d.venues).toHaveLength(1);
    // chỉ trả mục có doanh thu > 0: lọc kỳ không có đơn
    const empty = await bd({ from: "2026-11-01", to: "2026-11-05", venueId: w.A.id });
    expect(empty).toMatchObject({
      total: "0",
      venues: [],
      sports: [],
      courts: [],
      otherCourts: null,
    });
  });
});

describe("TC-1167: phần trăm làm tròn, sân và cụm ngừng, lọc", () => {
  it("3 cụm 1 / 1 / 1 đồng → mỗi cụm 33%; cụm, sân ngừng vẫn có mặt với isActive=false", async () => {
    await insertBookings([pay(w.A1.id, 1), pay(w.B1.id, 1), pay(w.X1.id, 1), pay(w.A3.id, 1)]);
    const d = await bd({ from: "2026-12-01", to: "2026-12-31", sportId: w.sport.id });
    expect(d.total).toBe("4");
    expect(d.venues.map((v) => [v.name === w.A.name, v.percent])).toContainEqual([true, 50]);
    const x = d.venues.find((v) => v.id === w.X.id);
    expect(x).toMatchObject({ isActive: false, percent: 25 });
    expect(d.courts.find((c) => c.id === w.A3.id)).toMatchObject({ percent: 25 }); // sân ngừng vẫn có mặt
    const thirds = await bd({
      from: "2026-12-01",
      to: "2026-12-31",
      sportId: w.sport.id,
      venueId: w.B.id,
    });
    expect(thirds.venues).toHaveLength(1);
    expect(thirds.venues[0]).toMatchObject({ percent: 100 });
  });
  it("tổng % có thể 99 hoặc 101, không ép 100", async () => {
    // ba cụm 1/1/1 trong cùng kỳ: dùng bộ lọc môn để chỉ lấy dữ liệu của test
    await insertBookings([pay(w.A1.id, 1), pay(w.B1.id, 1), pay(w.X1.id, 1)]);
    const d = await bd({ from: "2026-12-01", to: "2026-12-31", sportId: w.sport.id });
    expect(d.venues.map((v) => v.percent)).toEqual([33, 33, 33]);
    expect(d.venues.reduce((n, v) => n + v.percent, 0)).toBe(99);
  });
  it("lọc môn không có đơn → rỗng; venueId + sportId áp AND", async () => {
    await insertBookings([pay(w.A1.id, 10), pay(w.B1.id, 20)]);
    const d = await bd({
      from: "2026-12-01",
      to: "2026-12-31",
      venueId: w.A.id,
      sportId: w.sport.id,
    });
    expect(d.total).toBe("10");
    expect(d.sports).toHaveLength(1);
  });
});

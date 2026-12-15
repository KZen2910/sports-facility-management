import { describe, expect, it } from "vitest";
import { BookingStatus } from "../src/generated/prisma/enums";
import { type PricedSlot, toSlot } from "../src/modules/pricing/pricing.calc";
import { vietnamDayStartUtc } from "../src/utils/time";
import {
  type DashboardSeedCourt,
  dashboardSeedRange,
  planDashboardBookings,
  seedOfDate,
  seededRng,
} from "./seedDashboard";
import { currentAndPreviousMonth, monthlyExpenseOf, planVenueExpenses } from "./seedExpenses";
import { priceRulesFor, withPriceGap } from "./seedPrices";

// admin-analytics TC-1216 (QA, kiểm bằng dữ liệu): chạy đúng bộ sinh đơn mẫu của seed.ts
// (planDashboardBookings, cùng hạt giống theo ngày) trên các cụm / sân / bảng giá GIỐNG seed.ts, rồi so
// doanh thu thật (đơn CONFIRMED + CHECKED_IN) với chi phí do planVenueExpenses sinh. Không chạm DB.
// Bảng giá, giờ mở cửa, số sân con ở dưới sao chép từ api/prisma/seed.ts (mục "3. Cụm sân"); đổi seed.ts
// thì sửa lại ở đây. Chưa tính đơn mẫu lẻ của customer / khach2 (vài đơn, không đáng kể).

type SeedCourt = {
  price: { normal: number; peak: number; weekend: number };
  gap?: [string, string];
};
type SeedVenue = { id: number; name: string; open: string; close: string; courts: SeedCourt[] };

const P = (normal: number, peak: number, weekend: number) => ({ normal, peak, weekend });
const VENUES: SeedVenue[] = [
  {
    id: 1,
    name: "Ánh Dương",
    open: "06:00",
    close: "23:00",
    // 3 sân ĐANG hoạt động (Sân cầu lông 2 ngừng nên không có đơn mẫu)
    courts: [
      { price: P(300_000, 450_000, 500_000) },
      { price: P(300_000, 450_000, 500_000) },
      { price: P(80_000, 120_000, 120_000) },
    ],
  },
  {
    id: 2,
    name: "Sao Mai",
    open: "06:00",
    close: "23:00",
    courts: [
      { price: P(120_000, 180_000, 180_000) },
      { price: P(120_000, 180_000, 180_000) },
      { price: P(120_000, 180_000, 180_000) },
    ],
  },
  {
    id: 3,
    name: "Bình Minh",
    open: "05:00",
    close: "22:00",
    courts: [
      { price: P(70_000, 110_000, 110_000) },
      { price: P(70_000, 110_000, 110_000), gap: ["11:00", "13:00"] },
      { price: P(100_000, 150_000, 150_000) },
    ],
  },
  {
    id: 5,
    name: "Đêm Xanh",
    open: "06:00",
    close: "24:00",
    courts: [{ price: P(70_000, 110_000, 110_000) }],
  },
];
// Gió Nam: mọi sân ngừng (0 sân đang hoạt động, chi phí nền 10.000.000); Hoàng Hôn: cụm ngừng, không có
// đơn mẫu (seedDashboardBookings chỉ lấy cụm đang hoạt động) nhưng vẫn có chi phí

const NOW = new Date("2026-12-14T03:00:00Z");

const courtsOf = (v: SeedVenue): DashboardSeedCourt[] =>
  v.courts.map((c, i) => {
    const id = v.id * 100 + i;
    const full = priceRulesFor(id, c.price, v.open, v.close);
    const rules = c.gap ? withPriceGap(full, c.gap[0], c.gap[1]) : full;
    const rulesByDay = new Map<number, PricedSlot[]>();
    for (const r of rules) {
      const slot = {
        ...toSlot({ startTime: r.startTime, endTime: r.endTime }),
        pricePerHour: r.pricePerHour as PricedSlot["pricePerHour"],
      };
      rulesByDay.set(r.dayOfWeek, [...(rulesByDay.get(r.dayOfWeek) ?? []), slot]);
    }
    return { id, openTime: v.open, closeTime: v.close, rulesByDay };
  });

describe("TC-1216 (kiểm bằng dữ liệu seed): chi phí so với doanh thu đơn mẫu", () => {
  const courts = VENUES.flatMap(courtsOf);
  const bookings = planDashboardBookings({
    now: NOW,
    courts,
    customerIds: [901, 902, 903],
    existing: [],
    rng: seededRng(seedOfDate("2026-12-14")),
  });
  const [prevMonth, thisMonth] = currentAndPreviousMonth(NOW);
  const { from, to } = dashboardSeedRange(NOW);

  const monthOf = (d: Date) => {
    // tháng theo giờ VN: so với ngày 1 của hai tháng
    const edge = vietnamDayStartUtc(`${thisMonth}-01`).getTime();
    return d.getTime() >= edge ? thisMonth : prevMonth;
  };
  const revenue = (venueId: number, month: string) =>
    bookings
      .filter(
        (b) =>
          Math.floor(b.courtId / 100) === venueId &&
          (b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.CHECKED_IN) &&
          monthOf(b.startAt) === month,
      )
      .reduce((s, b) => s + Number(b.totalPrice), 0);

  it("khoảng sinh đơn phủ đủ 2 tháng của chi phí", () => {
    expect(from.slice(0, 7)).toBe(prevMonth);
    expect(to.slice(0, 7)).toBe(thisMonth);
    expect(bookings.length).toBeGreaterThan(100);
  });

  it("có ít nhất một cụm ĐANG hoạt động lỗ thật (chi > doanh thu) ở tháng trước và tháng này", () => {
    const rows = planVenueExpenses({
      now: NOW,
      venues: [
        ...VENUES.map((v) => ({ id: v.id, name: v.name, activeCourtCount: v.courts.length })),
      ],
    });
    const table = VENUES.map((v) => {
      const cost = (m: string) =>
        rows.filter((r) => r.venueId === v.id && r.month === m).reduce((s, r) => s + r.amount, 0);
      return {
        name: v.name,
        prevCost: cost(prevMonth),
        prevRevenue: revenue(v.id, prevMonth),
        thisCost: cost(thisMonth),
        thisRevenue: revenue(v.id, thisMonth),
      };
    });
    // Chi phí đúng công thức của seed
    for (const v of VENUES) {
      expect(table.find((t) => t.name === v.name)?.prevCost).toBe(
        monthlyExpenseOf(v.courts.length),
      );
    }
    console.info("QA seed (VND):", JSON.stringify(table));
    const lossBoth = table.filter((t) => t.prevCost > t.prevRevenue && t.thisCost > t.thisRevenue);
    expect(lossBoth.map((t) => t.name)).toContain("Đêm Xanh");
    // Và vẫn có cụm lãi
    const profitBoth = table.filter(
      (t) => t.prevCost < t.prevRevenue && t.thisCost < t.thisRevenue,
    );
    expect(profitBoth.length).toBeGreaterThanOrEqual(2);
  });
});

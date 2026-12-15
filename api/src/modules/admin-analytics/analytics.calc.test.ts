import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import {
  type CourtInfo,
  average,
  marginRate,
  metric,
  percentOfTotal,
  rateDiff,
  rollUpCourts,
} from "./analytics.calc";

// admin-analytics TC-1126..TC-1130 (hàm thuần tính chỉ số)

const D = (v: string | number) => new Prisma.Decimal(v);

describe("TC-1126: marginRate", () => {
  it("5.000.000 / 12.000.000 → 42 (41,67 nửa lên)", () => {
    expect(marginRate(D(5_000_000), D(12_000_000))).toBe(42);
  });
  it("−3.800.000 / 3.200.000 → −119 (−118,75)", () => {
    expect(marginRate(D(-3_800_000), D(3_200_000))).toBe(-119);
  });
  it("doanh thu 0 → null; lợi nhuận 0 → 0 (không −0)", () => {
    expect(marginRate(D(-5), D(0))).toBeNull();
    expect(Object.is(marginRate(D(0), D(100)), 0)).toBe(true);
  });
});

describe("TC-1127: average", () => {
  it("12.450.000 / 86 → 144.767", () => {
    expect(average(D(12_450_000), 86)?.toFixed(0)).toBe("144767");
  });
  it("0 đơn → null", () => {
    expect(average(D(100), 0)).toBeNull();
  });
  it("phần .5 làm tròn nửa lên", () => {
    expect(average(D(5), 2)?.toFixed(0)).toBe("3");
    expect(average(D(7), 2)?.toFixed(0)).toBe("4");
  });
});

describe("TC-1128: metric và rateDiff", () => {
  it("tăng 12%", () => {
    const m = metric(D(11_200_000), D(10_000_000));
    expect(m).toMatchObject({ direction: "up", changePercent: 12 });
    expect(m.previous?.toFixed(0)).toBe("10000000");
  });
  it("giảm, dưới 1% (vẫn up với dấu chính xác), bằng nhau", () => {
    expect(metric(D(90), D(100))).toMatchObject({ direction: "down", changePercent: -10 });
    expect(metric(D(1003), D(1000))).toMatchObject({ direction: "up", changePercent: 0 });
    expect(metric(D(5), D(5))).toMatchObject({ direction: "same", changePercent: 0 });
  });
  it("kỳ trước 0: không chia cho 0, changePercent null", () => {
    expect(metric(D(5), D(0))).toMatchObject({ direction: "up", changePercent: null });
  });
  it("không có kỳ trước (null) → không so", () => {
    expect(metric(D(5), null)).toEqual({
      value: D(5),
      previous: null,
      direction: null,
      changePercent: null,
    });
  });
  it("rateDiff dùng số đã làm tròn; một bên null → null", () => {
    expect(rateDiff(4, 6)).toBe(-2);
    expect(rateDiff(null, 6)).toBeNull();
    expect(rateDiff(4, null)).toBeNull();
  });
});

const court = (id: number, name: string, venue = 1, sport = 1): CourtInfo => ({
  id,
  name,
  isActive: true,
  venue: { id: venue, name: `Cụm ${venue}`, isActive: true },
  sport: { id: sport, name: `Môn ${sport}` },
});

describe("TC-1129: percentOfTotal, rollUpCourts", () => {
  it("1/3 → 33, 2/3 → 67; tổng 0 → 0", () => {
    expect(percentOfTotal(D(1), D(3))).toBe(33);
    expect(percentOfTotal(D(2), D(3))).toBe(67);
    expect(percentOfTotal(D(1), D(0))).toBe(0);
  });
  it("12 sân: top 10 giảm dần, hoà theo tên tiếng Việt, 2 sân cuối gộp Khác", () => {
    const names = [
      "Đông",
      "An",
      "Bình",
      "Cường",
      "Dũng",
      "Em",
      "Phú",
      "Giang",
      "Hải",
      "Khoa",
      "Lâm",
      "Minh",
    ];
    const courts = names.map((n, i) => court(i + 1, n, (i % 3) + 1, (i % 2) + 1));
    const amounts = [500, 500, 400, 390, 380, 370, 360, 350, 340, 330, 20, 10];
    const rows = courts.map((c, i) => ({ id: c.id, amount: D(amounts[i] ?? 0), count: 1 }));
    const r = rollUpCourts(rows, courts);
    expect(r.courts.map((c) => c.name).slice(0, 2)).toEqual(["An", "Đông"]);
    expect(r.courts).toHaveLength(10);
    expect(r.otherCourts).toMatchObject({ courtCount: 2, count: 2 });
    expect(r.otherCourts?.amount.toFixed(0)).toBe("30");
    const sumCourts = r.courts
      .reduce((s, c) => s.plus(c.amount), D(0))
      .plus(r.otherCourts?.amount ?? 0);
    expect(sumCourts.toFixed(0)).toBe(r.total.toFixed(0));
    expect(r.venues.reduce((s, v) => s.plus(v.amount), D(0)).toFixed(0)).toBe(r.total.toFixed(0));
    expect(r.sports.reduce((s, v) => s.plus(v.amount), D(0)).toFixed(0)).toBe(r.total.toFixed(0));
  });
  it("chỉ giữ mục có doanh thu > 0", () => {
    const courts = [court(1, "A"), court(2, "B")];
    const r = rollUpCourts(
      [
        { id: 1, amount: D(0), count: 0 },
        { id: 2, amount: D(10), count: 1 },
      ],
      courts,
    );
    expect(r.courts.map((c) => c.id)).toEqual([2]);
  });
});

describe("TC-1130: rollUpCourts biên", () => {
  it("đúng 10 sân → otherCourts null", () => {
    const courts = Array.from({ length: 10 }, (_, i) => court(i + 1, `S${i + 1}`));
    const rows = courts.map((c) => ({ id: c.id, amount: D(10), count: 1 }));
    expect(rollUpCourts(rows, courts).otherCourts).toBeNull();
  });
  it("0 sân → rỗng, total 0", () => {
    const r = rollUpCourts([], []);
    expect(r).toMatchObject({ courts: [], venues: [], sports: [], otherCourts: null });
    expect(r.total.isZero()).toBe(true);
  });
});

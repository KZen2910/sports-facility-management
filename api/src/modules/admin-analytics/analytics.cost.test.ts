import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { EXPENSE_CATEGORIES } from "../../lib/expenseCategory";
import {
  allocatedCost,
  apportionByCategory,
  costByBucket,
  missingCostNotices,
  venueMonthKey,
} from "./analytics.cost";
import { buckets, daysBetween, lastDayOfMonth } from "./analytics.periods";

// admin-analytics TC-1116..TC-1125, TC-1268 (hàm thuần phân bổ chi phí bằng Decimal, BR-10, ADR-0032)

const D = (v: string | number) => new Prisma.Decimal(v);
const cost = (c: string | number, month: string, from: string, to: string) =>
  allocatedCost(D(c), month, from, to).toFixed(0);

describe("TC-1116: 31.000.000 ₫ tháng 12, kỳ 14/12 - 20/12", () => {
  it("7.000.000 ₫, không có phần dư", () => {
    expect(cost(31_000_000, "2026-12-01", "2026-12-14", "2026-12-20")).toBe("7000000");
  });
});

describe("TC-1117: 10.000.000 ₫ tháng 12 (31 ngày)", () => {
  it("ngày 1..30 mỗi ngày 322.580, ngày 31 là 322.600", () => {
    for (let d = 1; d <= 30; d++) {
      const day = `2026-12-${String(d).padStart(2, "0")}`;
      expect(cost(10_000_000, "2026-12-01", day, day)).toBe("322580");
    }
    expect(cost(10_000_000, "2026-12-01", "2026-12-31", "2026-12-31")).toBe("322600");
    expect(cost(10_000_000, "2026-12-01", "2026-12-01", "2026-12-31")).toBe("10000000");
  });
});

describe("TC-1118: kỳ trọn tháng = đúng số đã nhập", () => {
  const months = ["2027-02-01", "2028-02-01", "2026-11-01", "2026-12-01"]; // 28, 29, 30, 31 ngày
  const totals = [1, 30, 31_000_000, 9_999_999_999, 10_000_000_000];
  it.each(months)("tháng %s", (month) => {
    const last = lastDayOfMonth(month);
    for (const c of totals) expect(cost(c, month, month, last)).toBe(String(c));
  });
  it("200 giá trị ngẫu nhiên cố định seed", () => {
    let seed = 20261214;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed;
    };
    for (let i = 0; i < 200; i++) {
      const c = (rnd() % 10_000_000_000) + 1;
      const month = months[rnd() % months.length] ?? "2026-12-01";
      expect(cost(c, month, month, lastDayOfMonth(month))).toBe(String(c));
    }
  });
});

describe("TC-1119: kỳ cắt ngang tháng", () => {
  const C = 10_000_000; // base 322.580, rem 20
  it("(a) 20/12 - 30/12: 11 ngày, không cộng phần dư", () => {
    expect(cost(C, "2026-12-01", "2026-12-20", "2026-12-30")).toBe(String(11 * 322_580));
  });
  it("(b) 30/12 - 31/12: base + (base + rem)", () => {
    expect(cost(C, "2026-12-01", "2026-12-30", "2026-12-31")).toBe(String(322_580 + 322_600));
  });
  it("(c) 25/11 - 05/12: phần tháng 11 (có ngày cuối nên có dư) + phần tháng 12", () => {
    // tháng 11 có 30 ngày: C = 10.000.000, base 333.333, rem 10; 6 ngày 25..30 chứa ngày cuối
    const nov = 333_333 * 6 + 10;
    const dec = 322_580 * 5;
    const sum = allocatedCost(D(C), "2026-11-01", "2026-11-25", "2026-12-05")
      .plus(allocatedCost(D(C), "2026-12-01", "2026-11-25", "2026-12-05"))
      .toFixed(0);
    expect(sum).toBe(String(nov + dec));
  });
  it("kỳ không giao với tháng → 0", () => {
    expect(cost(C, "2026-12-01", "2026-11-01", "2026-11-30")).toBe("0");
  });
});

describe("TC-1120: costByBucket cộng dồn, Σ điểm = chi phí cả kỳ", () => {
  const totals = [
    { venueId: 1, month: "2026-11-01", total: D(30_000_001) },
    { venueId: 1, month: "2026-12-01", total: D(31_000_007) },
    { venueId: 2, month: "2026-12-01", total: D(10_000_000) },
  ];
  it.each(["day", "week", "month"] as const)("độ chia %s", (group) => {
    const from = "2026-11-10";
    const to = "2026-12-20";
    const points = buckets(from, to, group);
    const perPoint = costByBucket(totals, points);
    const whole = costByBucket(totals, [{ from, to }])[0];
    expect(perPoint.reduce((s, x) => s.plus(x), D(0)).toFixed(0)).toBe(whole?.toFixed(0));
    expect(perPoint).toHaveLength(points.length);
  });
  it("không có khoản nào → 0 cho mọi điểm", () => {
    expect(
      costByBucket([], buckets("2026-12-01", "2026-12-31", "week")).every((x) => x.isZero()),
    ).toBe(true);
  });
});

const amounts = (o: Partial<Record<(typeof EXPENSE_CATEGORIES)[number], number>>) =>
  new Map(Object.entries(o).map(([k, v]) => [k as (typeof EXPENSE_CATEGORIES)[number], D(v)]));
const nonZero = (r: ReturnType<typeof apportionByCategory>) =>
  r.filter((x) => !x.amount.isZero()).map((x) => [x.category, x.amount.toFixed(0)]);

describe("TC-1121: apportionByCategory phần dư lớn nhất", () => {
  it("P = 100 chia 1 / 1 / 1 → 34 / 33 / 33", () => {
    const r = apportionByCategory(D(100), amounts({ ELECTRICITY: 1, WATER: 1, LABOR: 1 }));
    expect(nonZero(r)).toEqual([
      ["ELECTRICITY", "34"],
      ["WATER", "33"],
      ["LABOR", "33"],
    ]);
  });
  it("Σ danh mục = P; kỳ trọn tháng (P = C) → đúng số đã nhập", () => {
    const a = amounts({ ELECTRICITY: 4_500_000, RENT: 15_000_000, OTHER: 123_457 });
    const part = apportionByCategory(D(7_777_777), a);
    expect(part.reduce((s, x) => s.plus(x.amount), D(0)).toFixed(0)).toBe("7777777");
    const full = apportionByCategory(D(19_623_457), a);
    expect(nonZero(full)).toEqual([
      ["ELECTRICITY", "4500000"],
      ["RENT", "15000000"],
      ["OTHER", "123457"],
    ]);
  });
});

describe("TC-1122: apportionByCategory biên", () => {
  it("phần lẻ bằng nhau → theo thứ tự EXPENSE_CATEGORIES, ổn định", () => {
    const a = amounts({ WATER: 1, RENT: 1, SUPPLIES: 1 });
    const r1 = nonZero(apportionByCategory(D(100), a));
    const r2 = nonZero(apportionByCategory(D(100), a));
    expect(r1).toEqual(r2);
    expect(r1).toEqual([
      ["WATER", "34"],
      ["RENT", "33"],
      ["SUPPLIES", "33"],
    ]);
  });
  it("P = 0, C = 0 → toàn 0, không chia cho 0", () => {
    expect(nonZero(apportionByCategory(D(0), amounts({ WATER: 5 })))).toEqual([]);
    expect(nonZero(apportionByCategory(D(10), amounts({})))).toEqual([]);
  });
  it("một danh mục → nhận cả P", () => {
    expect(nonZero(apportionByCategory(D(7), amounts({ LABOR: 99 })))).toEqual([["LABOR", "7"]]);
  });
});

describe("TC-1123: tổng lớn hơn MAX_SAFE_INTEGER vẫn đúng từng đồng", () => {
  it("12 cụm × 13 tháng, mỗi cụm – tháng gần 10^14 (nhiều khoản), so với BigInt", () => {
    const totals = [];
    for (let v = 1; v <= 12; v++) {
      for (let m = 0; m < 13; m++) {
        const month = `${2026 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`;
        totals.push({ venueId: v, month, total: D(`${99_999_999_999_999n - BigInt(v)}`) });
      }
    }
    const [sum] = costByBucket(totals, [{ from: "2026-01-01", to: "2027-01-31" }]);
    let expected = 0n;
    for (const t of totals) expected += BigInt(t.total.toFixed(0));
    expect(sum?.toFixed(0)).toBe(expected.toString());
    expect(expected > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(daysBetween("2026-01-01", "2027-01-31")).toBe(396);
  });
  it("analytics.cost.ts không dùng Float / Number trên tiền", () => {
    const src = readFileSync(join(__dirname, "analytics.cost.ts"), "utf8");
    expect(src).not.toMatch(/parseFloat|Math\.round|\bNumber\(/);
  });
});

const venue = (id: number, name: string, isActive: boolean, createdAt: string) => ({
  id,
  name,
  isActive,
  createdAt: new Date(createdAt),
});
const notices = (p: Partial<Parameters<typeof missingCostNotices>[0]> & { months: string[] }) =>
  missingCostNotices({
    venues: [],
    entered: new Set(),
    revenueVenueMonths: new Set(),
    currentMonth: "2026-12",
    ...p,
  });

describe("TC-1124: missingCostNotices theo tháng", () => {
  it("tháng qua → warning, tháng hiện tại → info, tương lai → không báo", () => {
    const venues = [venue(1, "Cụm B", true, "2026-01-01T00:00:00Z")];
    expect(notices({ months: ["2026-11"], venues })).toEqual([
      { venueId: 1, venueName: "Cụm B", month: "2026-11", level: "warning" },
    ]);
    expect(notices({ months: ["2026-12"], venues })[0]?.level).toBe("info");
    expect(notices({ months: ["2027-01"], venues })).toEqual([]);
  });
});

describe("TC-1125: missingCostNotices theo cụm", () => {
  const key = venueMonthKey;
  it("cụm ngừng không doanh thu → không báo; có doanh thu → báo", () => {
    const venues = [venue(2, "Cụm X", false, "2026-01-01T00:00:00Z")];
    expect(notices({ months: ["2026-11"], venues })).toEqual([]);
    expect(
      notices({ months: ["2026-11"], venues, revenueVenueMonths: new Set([key(2, "2026-11")]) }),
    ).toHaveLength(1);
  });
  it("có khoản hoặc đã đánh dấu (entered) → không báo, kể cả có doanh thu", () => {
    const venues = [venue(1, "Cụm A", true, "2026-01-01T00:00:00Z")];
    expect(
      notices({
        months: ["2026-11"],
        venues,
        entered: new Set([key(1, "2026-11")]),
        revenueVenueMonths: new Set([key(1, "2026-11")]),
      }),
    ).toEqual([]);
  });
  it("sắp theo tháng rồi tên tiếng Việt", () => {
    const venues = [
      venue(1, "Đông", true, "2026-01-01T00:00:00Z"),
      venue(2, "An", true, "2026-01-01T00:00:00Z"),
    ];
    const r = notices({ months: ["2026-11", "2026-10"], venues });
    expect(r.map((n) => `${n.month} ${n.venueName}`)).toEqual([
      "2026-10 An",
      "2026-10 Đông",
      "2026-11 An",
      "2026-11 Đông",
    ]);
  });
});

describe("TC-1268: cụm tạo giữa kỳ (giờ VN) – QB-1", () => {
  const entered = new Set<string>();
  it("cụm tạo 05/12, không doanh thu tháng 11 → không báo tháng 11; có doanh thu → báo", () => {
    const venues = [venue(1, "Cụm mới", true, "2026-12-05T03:00:00Z")];
    expect(notices({ months: ["2026-11", "2026-12"], venues, entered })).toEqual([
      { venueId: 1, venueName: "Cụm mới", month: "2026-12", level: "info" },
    ]);
    const withRev = notices({
      months: ["2026-11"],
      venues,
      revenueVenueMonths: new Set([venueMonthKey(1, "2026-11")]),
    });
    expect(withRev).toHaveLength(1);
  });
  it("ranh giới cuối tháng theo giờ VN: 30/11 23:30 VN báo, 01/12 00:30 VN không báo tháng 11", () => {
    const before = [venue(1, "A", true, "2026-11-30T16:30:00Z")]; // 23:30 VN ngày 30/11
    const after = [venue(2, "B", true, "2026-11-30T17:30:00Z")]; // 00:30 VN ngày 01/12
    expect(notices({ months: ["2026-11"], venues: before })).toHaveLength(1);
    expect(notices({ months: ["2026-11"], venues: after })).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  ESTIMATED_MONTHLY_REVENUE_PER_COURT,
  type ExpenseSeedVenue,
  currentAndPreviousMonth,
  monthlyExpenseOf,
  planVenueExpenses,
} from "./seedExpenses";

// admin-analytics TC-1215, TC-1216 (design 3.3): planVenueExpenses thuần

const NOW = new Date("2026-12-14T03:00:00Z");
const VENUES: ExpenseSeedVenue[] = [
  { id: 1, name: "Ánh Dương", activeCourtCount: 3 },
  { id: 2, name: "Sao Mai", activeCourtCount: 2 },
  { id: 3, name: "Bình Minh", activeCourtCount: 3 },
  { id: 4, name: "Gió Nam", activeCourtCount: 0 },
  { id: 5, name: "Đêm Xanh", activeCourtCount: 1 },
  { id: 6, name: "Hoàng Hôn", activeCourtCount: 0 },
];

describe("TC-1215: planVenueExpenses", () => {
  const rows = planVenueExpenses({ now: NOW, venues: VENUES });

  it("đủ 2 tháng (tháng trước, tháng này giờ VN) × mọi cụm", () => {
    expect(currentAndPreviousMonth(NOW)).toEqual(["2026-11", "2026-12"]);
    for (const v of VENUES) {
      for (const month of ["2026-11", "2026-12"]) {
        expect(
          rows.some((r) => r.venueId === v.id && r.month === month),
          `${v.name} ${month}`,
        ).toBe(true);
      }
    }
    expect([...new Set(rows.map((r) => r.month))].sort()).toEqual(["2026-11", "2026-12"]);
  });
  it("tháng theo giờ VN: 00:30 ngày 01/01 VN (17:30 UTC 31/12) đã là tháng mới", () => {
    expect(currentAndPreviousMonth(new Date("2026-12-31T17:30:00Z"))).toEqual([
      "2026-12",
      "2027-01",
    ]);
    expect(currentAndPreviousMonth(new Date("2026-12-31T16:30:00Z"))).toEqual([
      "2026-11",
      "2026-12",
    ]);
  });
  it("amount > 0, là số nguyên tròn nghìn", () => {
    for (const r of rows) {
      expect(Number.isSafeInteger(r.amount)).toBe(true);
      expect(r.amount).toBeGreaterThan(0);
      expect(r.amount % 1000).toBe(0);
    }
  });
  it("tổng mỗi cụm – tháng đúng bằng chi phí theo quy mô; có đủ danh mục chính", () => {
    for (const v of VENUES) {
      for (const month of ["2026-11", "2026-12"]) {
        const mine = rows.filter((r) => r.venueId === v.id && r.month === month);
        const sum = mine.reduce((s, r) => s + r.amount, 0);
        expect(sum).toBe(monthlyExpenseOf(v.activeCourtCount));
        const cats = new Set(mine.map((r) => r.category));
        for (const c of ["RENT", "LABOR", "ELECTRICITY", "WATER", "MAINTENANCE"] as const) {
          expect(cats.has(c), `${v.name} ${month} ${c}`).toBe(true);
        }
      }
    }
  });
  it("có một khoản điện tách 2 hoá đơn; danh mục Khác không dùng (không cần ghi chú)", () => {
    const first = rows.filter(
      (r) => r.venueId === 1 && r.month === "2026-12" && r.category === "ELECTRICITY",
    );
    expect(first).toHaveLength(2);
    expect(rows.some((r) => r.category === "OTHER")).toBe(false);
  });
  it("không có cụm – tháng nào thiếu chi phí (mỗi cụm đều có khoản)", () => {
    const keys = new Set(rows.map((r) => `${r.venueId}|${r.month}`));
    expect(keys.size).toBe(VENUES.length * 2);
  });
  it("ghi chú không vượt 200 ký tự", () => {
    for (const r of rows) expect((r.note ?? "").length).toBeLessThanOrEqual(200);
  });
});

describe("TC-1216: có cụm lỗ, có cụm lãi; hàm ổn định", () => {
  it("ít nhất một cụm có tổng chi > doanh thu dự kiến, cụm lớn có lãi", () => {
    const loss = VENUES.filter(
      (v) =>
        v.activeCourtCount > 0 &&
        monthlyExpenseOf(v.activeCourtCount) >
          v.activeCourtCount * ESTIMATED_MONTHLY_REVENUE_PER_COURT,
    );
    expect(loss.map((v) => v.name)).toEqual(["Đêm Xanh"]);
    const profit = VENUES.filter(
      (v) =>
        v.activeCourtCount > 1 &&
        monthlyExpenseOf(v.activeCourtCount) <
          v.activeCourtCount * ESTIMATED_MONTHLY_REVENUE_PER_COURT,
    );
    expect(profit.length).toBeGreaterThanOrEqual(3);
  });
  it("gọi lại cho cùng đầu vào ra cùng kết quả (seed chạy lại không nhân đôi: seed.ts xoá rồi tạo lại)", () => {
    expect(planVenueExpenses({ now: NOW, venues: VENUES })).toEqual(
      planVenueExpenses({ now: NOW, venues: VENUES }),
    );
  });
});

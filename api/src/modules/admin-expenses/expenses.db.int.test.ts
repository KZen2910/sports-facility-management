import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { dashboardWorld, type DashboardWorld } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { mkExpense, wipeExpenses } from "../../../test/analyticsFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-analytics TC-1203 (ràng buộc ở mức DB: CHECK và khoá ngoại)

let w: DashboardWorld;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
});
afterAll(async () => {
  try {
    await wipeExpenses([w.A.id, w.B.id, w.X.id, w.E.id]);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const insert = (month: string, amount: number) => prisma.$executeRaw`
  INSERT INTO venue_expenses (venue_id, month, category, amount, version, created_by_id, updated_by_id, created_at, updated_at)
  VALUES (${w.A.id}, ${month}, 'RENT', ${amount}, 1, ${w.QL.user.id}, ${w.QL.user.id}, NOW(3), NOW(3))`;

describe("TC-1203: CHECK và khoá ngoại", () => {
  it("CHECK chặn month khác ngày 1 và amount ≤ 0", async () => {
    await expect(insert("2026-12-02", 1_000)).rejects.toThrow();
    await expect(insert("2026-12-01", 0)).rejects.toThrow();
    await expect(insert("2026-12-01", -5)).rejects.toThrow();
    await expect(insert("2026-12-01", 1_000)).resolves.toBe(1);
  });
  it("CHECK chặn dấu 'không có chi phí' khác ngày 1", async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO venue_expense_free_months (venue_id, month, marked_by_id, marked_at)
        VALUES (${w.B.id}, '2026-12-15', ${w.QL.user.id}, NOW(3))`,
    ).rejects.toThrow();
  });
  it("khoá ngoại chặn xoá cụm còn khoản chi", async () => {
    await mkExpense({ venueId: w.B.id, month: "2026-12", amount: 5_000, userId: w.QL.user.id });
    await expect(prisma.venue.delete({ where: { id: w.B.id } })).rejects.toThrow();
  });
});

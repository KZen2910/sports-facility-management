import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { dashboardWorld, type DashboardWorld } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getExpenses,
  mkExpense,
  sendExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics TC-1201 (Quản lý demo xem được, không ghi được chi phí, BR-16, AC-05.6)

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let w: DashboardWorld;
let demo: string;
let expenseId: number;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
  demo = await cookieFor(w.QLD.user);
  expenseId = (
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000, userId: w.QL.user.id })
  ).id;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses([w.A.id, w.B.id, w.X.id, w.E.id]);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const DEMO_ERROR = {
  code: "DEMO_ACCOUNT_READONLY",
  message: "Tài khoản demo không được thực hiện thao tác này",
};

describe("TC-1201: Quản lý demo gọi E2–E6", () => {
  const valid = { month: "2026-12", venueId: 1, category: "RENT", amount: "1000" };
  const calls = (id: number) =>
    [
      ["E2", () => sendExpense("post", "", demo, { body: valid })],
      ["E2 body sai", () => sendExpense("post", "", demo, { body: { month: "x" } })],
      [
        "E3",
        () =>
          sendExpense("put", `/${id}`, demo, {
            body: { version: 1, category: "RENT", amount: "5", note: null },
          }),
      ],
      ["E3 body sai", () => sendExpense("put", `/${id}`, demo, { body: { foo: 1 } })],
      ["E4", () => sendExpense("delete", `/${id}`, demo, { query: { version: 1 } })],
      ["E4 query sai", () => sendExpense("delete", `/${id}`, demo, { query: { version: "abc" } })],
      [
        "E5",
        () => sendExpense("put", "/no-expense", demo, { body: { month: "2026-12", venueId: 1 } }),
      ],
      ["E5 body sai", () => sendExpense("put", "/no-expense", demo, { body: {} })],
      [
        "E6",
        () =>
          sendExpense("delete", "/no-expense", demo, { query: { month: "2026-12", venueId: 1 } }),
      ],
      ["E6 query sai", () => sendExpense("delete", "/no-expense", demo, { query: { month: "x" } })],
    ] as const;

  it("mọi route ghi 403 DEMO_ACCOUNT_READONLY, kể cả body sai; DB không đổi", async () => {
    const before = await prisma.venueExpense.findUniqueOrThrow({ where: { id: expenseId } });
    for (const [name, call] of calls(expenseId)) {
      const res = await call();
      expect(res.status, name).toBe(403);
      expect(res.body.error, name).toEqual(DEMO_ERROR);
    }
    const after = await prisma.venueExpense.findUniqueOrThrow({ where: { id: expenseId } });
    expect(after.version).toBe(before.version);
    expect(after.amount.toFixed(0)).toBe(before.amount.toFixed(0));
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.A.id } })).toBe(0);
  });
  it("demo gọi E1 vẫn 200", async () => {
    const res = await getExpenses(demo, { month: "2026-12" });
    expect(res.status).toBe(200);
  });
});

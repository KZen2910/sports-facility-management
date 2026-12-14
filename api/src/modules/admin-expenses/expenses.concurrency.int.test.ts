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

// admin-analytics TC-1198..TC-1200 (đồng thời: khoá lạc quan bằng version, design 5)

let w: DashboardWorld;
let ql: string;
let ql2: string;
const ids = () => [w.A.id, w.B.id, w.X.id, w.E.id];

const put = (id: number, cookie: string, version: number, amount: string) =>
  sendExpense("put", `/${id}`, cookie, {
    body: { version, category: "ELECTRICITY", amount, note: null },
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ql2 = await cookieFor(w.QLD.user);
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeExpenses(ids());
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses(ids());
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1198: hai PUT song song cùng version", () => {
  it("đúng một 200, một 409 EXPENSE_CHANGED; version cuối là 2", async () => {
    const e = await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 1_000,
      userId: w.QL.user.id,
    });
    for (let round = 0; round < 5; round++) {
      const row = await prisma.venueExpense.findUniqueOrThrow({ where: { id: e.id } });
      const [a, b] = await Promise.all([
        put(e.id, ql, row.version, String(2_000 + round)),
        put(e.id, ql2, row.version, String(3_000 + round)),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const loser = a.status === 409 ? a : b;
      expect(loser.body.error.code).toBe("EXPENSE_CHANGED");
      const after = await prisma.venueExpense.findUniqueOrThrow({ where: { id: e.id } });
      expect(after.version).toBe(row.version + 1);
    }
  });
});

describe("TC-1199: PUT sau DELETE, hai DELETE song song", () => {
  it("PUT sau DELETE → 404 EXPENSE_NOT_FOUND", async () => {
    const e = await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 1_000,
      userId: w.QL.user.id,
    });
    expect((await sendExpense("delete", `/${e.id}`, ql, { query: { version: 1 } })).status).toBe(
      204,
    );
    const res = await put(e.id, ql2, 1, "5");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("EXPENSE_NOT_FOUND");
  });
  it("hai DELETE song song: một 204, một 404 hoặc 409, không 500", async () => {
    const e = await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 1_000,
      userId: w.QL.user.id,
    });
    const [a, b] = await Promise.all([
      sendExpense("delete", `/${e.id}`, ql, { query: { version: 1 } }),
      sendExpense("delete", `/${e.id}`, ql2, { query: { version: 1 } }),
    ]);
    const codes = [a.status, b.status].sort();
    expect(codes[0]).toBe(204);
    expect([404, 409]).toContain(codes[1]);
  });
});

describe("TC-1200: đánh dấu song song với thêm khoản", () => {
  it("không 500; kết quả cuối E1 ENTERED", async () => {
    for (let round = 0; round < 5; round++) {
      await wipeExpenses(ids());
      const [mark, add] = await Promise.all([
        sendExpense("put", "/no-expense", ql, { body: { month: "2026-12", venueId: w.A.id } }),
        sendExpense("post", "", ql2, {
          body: {
            month: "2026-12",
            venueId: w.A.id,
            category: "WATER",
            amount: "1000",
            note: null,
          },
        }),
      ]);
      expect(mark.status).not.toBe(500);
      expect([200, 409]).toContain(mark.status);
      expect(add.status).toBe(201);
      const res = await getExpenses(ql, { month: "2026-12", venueId: w.A.id });
      expect(res.body.data.venues[0].status).toBe("ENTERED");
      // A1 coi cụm – tháng là đã nhập (không cảnh báo thiếu)
      const s = await (
        await import("../../../test/analyticsFixtures")
      ).getAnalytics("summary", ql, {
        from: "2026-12-01",
        to: "2026-12-14",
        venueId: w.A.id,
      });
      expect(s.status).toBe(200);
      expect(
        s.body.data.cost.notices.find((n: { month: string }) => n.month === "2026-12"),
      ).toBeUndefined();
    }
  });
});

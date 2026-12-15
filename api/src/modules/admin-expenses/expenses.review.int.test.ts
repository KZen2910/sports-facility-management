import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { dashboardWorld, type DashboardWorld } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getExpenses,
  mkExpense,
  mkFreeMonth,
  sendExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics review: G1 (xoá khoản kèm dấu "không có chi phí"), T-3 (log thao tác ghi), T-4 (note)

let w: DashboardWorld;
let ql: string;
let ids: number[];

const statusOf = async (venueId: number, month = "2026-12") => {
  const res = await getExpenses(ql, { month });
  expect(res.status).toBe(200);
  const venues = res.body.data.venues as { id: number; status: string }[];
  return venues.find((v) => v.id === venueId)?.status;
};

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

describe("G1: xoá khoản chi xoá luôn dấu 'không có chi phí' của cùng cụm – tháng", () => {
  it("khoản duy nhất + dấu cũ sót lại (sau lần đua) → xoá xong cụm – tháng là MISSING, không phải NO_EXPENSE", async () => {
    const item = await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 1_000_000,
      userId: w.QL.user.id,
    });
    await mkFreeMonth(w.A.id, "2026-12", w.QL.user.id); // dấu sót lại do đua
    expect(await statusOf(w.A.id)).toBe("ENTERED");

    const del = await sendExpense("delete", `/${item.id}`, ql, { query: { version: 1 } });
    expect(del.status).toBe(204);
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.A.id } })).toBe(0);
    expect(await statusOf(w.A.id)).toBe("MISSING");
  });

  it("dấu của cụm khác hoặc tháng khác không bị xoá; xoá thất bại (sai version) giữ nguyên dấu", async () => {
    const item = await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      amount: 1_000_000,
      userId: w.QL.user.id,
    });
    await mkFreeMonth(w.A.id, "2026-12", w.QL.user.id);
    await mkFreeMonth(w.B.id, "2026-12", w.QL.user.id);
    await mkFreeMonth(w.A.id, "2026-11", w.QL.user.id);

    const bad = await sendExpense("delete", `/${item.id}`, ql, { query: { version: 9 } });
    expect(bad.status).toBe(409);
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.A.id } })).toBe(2);

    expect((await sendExpense("delete", `/${item.id}`, ql, { query: { version: 1 } })).status).toBe(
      204,
    );
    const left = await prisma.venueExpenseFreeMonth.findMany({
      where: { venueId: { in: [w.A.id, w.B.id] } },
      select: { venueId: true, month: true },
    });
    expect(left.map((f) => f.venueId).sort()).toEqual([w.A.id, w.B.id].sort());
    expect(await statusOf(w.B.id)).toBe("NO_EXPENSE");
    expect(await statusOf(w.A.id, "2026-11")).toBe("NO_EXPENSE");
  });

  it("xoá không có khoản: 404 EXPENSE_NOT_FOUND và không đụng dấu", async () => {
    await mkFreeMonth(w.A.id, "2026-12", w.QL.user.id);
    const res = await sendExpense("delete", "/2147000000", ql, { query: { version: 1 } });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("EXPENSE_NOT_FOUND");
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.A.id } })).toBe(1);
  });
});

describe("T-3: log có cấu trúc cho thao tác ghi", () => {
  it("thêm / sửa / xoá / đánh dấu / bỏ đánh dấu → mỗi lần một dòng, không có note và số tiền", async () => {
    const logs = captureLogs();
    try {
      const note = "Ghi chu-bi-mat-123";
      const created = await sendExpense("post", "", ql, {
        body: {
          month: "2026-12",
          venueId: w.A.id,
          category: "ELECTRICITY",
          amount: "4567891",
          note,
        },
      });
      expect(created.status).toBe(201);
      const id = created.body.data.id as number;
      const updated = await sendExpense("put", `/${id}`, ql, {
        body: { version: 1, category: "WATER", amount: "7654321", note },
      });
      expect(updated.status).toBe(200);
      expect((await sendExpense("delete", `/${id}`, ql, { query: { version: 2 } })).status).toBe(
        204,
      );
      const q = { month: "2026-12", venueId: w.B.id };
      expect((await sendExpense("put", "/no-expense", ql, { body: q })).status).toBe(200);
      expect((await sendExpense("delete", "/no-expense", ql, { query: q })).status).toBe(204);

      const mine = logs.entries().filter((e) => String(e["event"] ?? "").startsWith("expense_"));
      const userId = w.QL.user.id;
      expect(
        mine.map(({ event, userId: u, expenseId, venueId, month }) => ({
          event,
          u,
          expenseId,
          venueId,
          month,
        })),
      ).toEqual([
        { event: "expense_created", u: userId, expenseId: id, venueId: w.A.id, month: "2026-12" },
        { event: "expense_updated", u: userId, expenseId: id, venueId: w.A.id, month: "2026-12" },
        { event: "expense_deleted", u: userId, expenseId: id, venueId: w.A.id, month: "2026-12" },
        {
          event: "expense_no_expense_marked",
          u: userId,
          expenseId: null,
          venueId: w.B.id,
          month: "2026-12",
        },
        {
          event: "expense_no_expense_unmarked",
          u: userId,
          expenseId: null,
          venueId: w.B.id,
          month: "2026-12",
        },
      ]);
      const raw = logs.lines.filter((l) => l.includes('"event":"expense_')).join("\n");
      for (const secret of [note, "4567891", "7654321", "amount", "note"]) {
        expect(raw).not.toContain(secret);
      }
    } finally {
      logs.stop();
    }
  });

  it("thao tác thất bại (409, 400, 404) không ghi dòng expense_*", async () => {
    const logs = captureLogs();
    try {
      await sendExpense("put", "/2147000000", ql, {
        body: { version: 1, category: "WATER", amount: "1000", note: null },
      });
      await sendExpense("post", "", ql, { body: { month: "bad" } });
      await sendExpense("delete", "/2147000000", ql, { query: { version: 1 } });
      await sendExpense("put", "/no-expense", ql, {
        body: { month: "2026-12", venueId: 999_999_9 },
      });
      expect(logs.lines.filter((l) => l.includes('"event":"expense_')).length).toBe(0);
    } finally {
      logs.stop();
    }
  });
});

describe("T-4: note chỉ gồm ký tự zero-width qua API", () => {
  it("POST danh mục Khác với note toàn U+200B → 400, không tạo khoản", async () => {
    const res = await sendExpense("post", "", ql, {
      body: {
        month: "2026-12",
        venueId: w.A.id,
        category: "OTHER",
        amount: "1000",
        note: "​​",
      },
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain("Ghi chú chứa ký tự không hợp lệ");
    expect(await prisma.venueExpense.count({ where: { venueId: w.A.id } })).toBe(0);
  });
});

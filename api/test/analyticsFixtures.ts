import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import type { ExpenseCategory } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { toDbDate } from "../src/utils/time";

// Dữ liệu và request cho test tích hợp admin-analytics. "Bây giờ" = Thứ Hai 14/12/2026 10:00 giờ VN
// (requirements). Thế giới dùng lại dashboardWorld (test/dashboardFixtures.ts).

export const NOW_A = new Date("2026-12-14T03:00:00.000Z");

export type AnalyticsPath =
  "summary" | "timeseries" | "breakdown" | "occupancy" | "customers" | "export";

export const getAnalytics = (
  path: AnalyticsPath | string,
  cookie: string | undefined,
  query: Record<string, unknown> | string = {},
) => {
  const req = request(app).get(`/api/admin/analytics/${path}`).query(query);
  return cookie ? req.set("Cookie", cookie) : req;
};

export const getExpenses = (
  cookie: string | undefined,
  query: Record<string, unknown> | string = {},
) => {
  const req = request(app).get("/api/admin/expenses").query(query);
  return cookie ? req.set("Cookie", cookie) : req;
};

type Method = "post" | "put" | "delete";
export const sendExpense = (
  method: Method,
  path: string,
  cookie: string | undefined,
  { body, query }: { body?: unknown; query?: Record<string, unknown> | string } = {},
) => {
  let req = request(app)[method](`/api/admin/expenses${path}`);
  if (query !== undefined) req = req.query(query);
  if (cookie) req = req.set("Cookie", cookie);
  return body === undefined ? req : req.send(body as object);
};

// Khoản chi ghi thẳng DB (bỏ qua API): month "yyyy-MM" → ngày 1
export const mkExpense = (d: {
  venueId: number;
  month: string;
  category?: ExpenseCategory;
  amount: number | string;
  userId: number;
  note?: string | null;
}) =>
  prisma.venueExpense.create({
    data: {
      venueId: d.venueId,
      month: toDbDate(`${d.month}-01`),
      category: d.category ?? "RENT",
      amount: new Prisma.Decimal(d.amount),
      note: d.note ?? null,
      createdById: d.userId,
      updatedById: d.userId,
    },
  });

export const mkFreeMonth = (venueId: number, month: string, userId: number) =>
  prisma.venueExpenseFreeMonth.create({
    data: { venueId, month: toDbDate(`${month}-01`), markedById: userId },
  });

export const wipeExpenses = async (venueIds: number[]) => {
  await prisma.venueExpense.deleteMany({ where: { venueId: { in: venueIds } } });
  await prisma.venueExpenseFreeMonth.deleteMany({ where: { venueId: { in: venueIds } } });
};

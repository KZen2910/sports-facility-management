import { Prisma } from "../../generated/prisma/client";
import type { ExpenseCategory } from "../../generated/prisma/enums";
import { expenseCategoryIndex } from "../../lib/expenseCategory";
import { venueNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { toDbDate, vietnamDateString } from "../../utils/time";
import { expenseChanged, expenseMonthHasItems, expenseNotFound } from "./expenses.errors";
import type {
  CreateBody,
  DeleteQuery,
  ListQuery,
  NoExpenseInput,
  UpdateBody,
} from "./expenses.schema";

// Chi phí theo cụm – tháng (design admin-analytics 2.11, ADR-0032). `month` lưu là NGÀY 1 (DATE).
// Khoá lạc quan bằng `version`: UPDATE / DELETE có điều kiện `version`; 0 dòng → đọc lại `id` để phân
// biệt 404 (đã xoá) và 409 (đã bị sửa). Không trả email người sửa.

const monthDate = (month: string): Date => toDbDate(`${month}-01`);
const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const money = (d: Prisma.Decimal): string => d.toFixed(0);

const itemSelect = {
  id: true,
  category: true,
  amount: true,
  note: true,
  version: true,
  updatedAt: true,
  updatedBy: { select: { id: true, name: true } },
} as const satisfies Prisma.VenueExpenseSelect;

type ItemRow = Prisma.VenueExpenseGetPayload<{ select: typeof itemSelect }>;

export type ExpenseItem = {
  id: number;
  category: ExpenseCategory;
  amount: string;
  note: string | null;
  version: number;
  updatedAt: string;
  updatedBy: { id: number; name: string };
};

const toItem = (r: ItemRow): ExpenseItem => ({
  id: r.id,
  category: r.category,
  amount: money(r.amount),
  note: r.note,
  version: r.version,
  updatedAt: r.updatedAt.toISOString(),
  updatedBy: { id: r.updatedBy.id, name: r.updatedBy.name },
});

export type ExpenseStatus = "ENTERED" | "NO_EXPENSE" | "MISSING";

export const getExpenses = async (query: ListQuery, now: Date = new Date()) => {
  const month = query.month ?? vietnamDateString(now).slice(0, 7);
  const { venueId } = query;
  if (venueId !== undefined) {
    const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
    if (!v) throw venueNotFound();
  }
  const where = { month: monthDate(month), ...(venueId === undefined ? {} : { venueId }) };
  const rows = await prisma.venueExpense.findMany({
    where,
    select: { ...itemSelect, venueId: true },
  });
  const free = await prisma.venueExpenseFreeMonth.findMany({ where, select: { venueId: true } });

  const itemsByVenue = new Map<number, ExpenseItem[]>();
  const sortedRows = [...rows].sort(
    (a, b) => expenseCategoryIndex(a.category) - expenseCategoryIndex(b.category) || a.id - b.id,
  );
  for (const r of sortedRows) {
    const list = itemsByVenue.get(r.venueId) ?? [];
    list.push(toItem(r));
    itemsByVenue.set(r.venueId, list);
  }
  const freeIds = new Set(free.map((f) => f.venueId));
  const extraIds = [...new Set([...itemsByVenue.keys(), ...freeIds])];

  // Cụm đang hoạt động + cụm đã ngừng nhưng có khoản chi hoặc dấu trong tháng (hoặc đúng cụm được lọc)
  const venues = await prisma.venue.findMany({
    where:
      venueId !== undefined
        ? { id: venueId }
        : { OR: [{ isActive: true }, { id: { in: extraIds } }] },
    select: { id: true, name: true, isActive: true },
  });
  const out = venues
    .map((v) => {
      const items = itemsByVenue.get(v.id) ?? [];
      const total = items.reduce((s, i) => s.plus(i.amount), D(0));
      // Dấu cũ còn sót khi đã có khoản bị bỏ qua (TQ-5)
      const status: ExpenseStatus =
        items.length > 0 ? "ENTERED" : freeIds.has(v.id) ? "NO_EXPENSE" : "MISSING";
      return { id: v.id, name: v.name, isActive: v.isActive, status, total, items };
    })
    .sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        a.name.localeCompare(b.name, "vi") ||
        a.id - b.id,
    );
  return {
    month,
    total: money(out.reduce((s, v) => s.plus(v.total), D(0))),
    venues: out.map((v) => ({ ...v, total: money(v.total) })),
  };
};

export const createExpense = async (body: CreateBody, userId: number): Promise<ExpenseItem> => {
  const month = monthDate(body.month);
  const row = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const venue = await tx.venue.findUnique({
          where: { id: body.venueId },
          select: { id: true },
        });
        if (!venue) throw venueNotFound();
        const created = await tx.venueExpense.create({
          data: {
            venueId: body.venueId,
            month,
            category: body.category,
            amount: D(body.amount.toString()),
            note: body.note,
            createdById: userId,
            updatedById: userId,
          },
          select: itemSelect,
        });
        // Thêm khoản đầu tiên thì tự bỏ dấu "không có chi phí" (AC-05.1)
        await tx.venueExpenseFreeMonth.deleteMany({ where: { venueId: body.venueId, month } });
        return created;
      }),
    { label: "expenses.create" },
  );
  return toItem(row);
};

export const updateExpense = async (
  id: number,
  body: UpdateBody,
  userId: number,
): Promise<ExpenseItem> => {
  const row = await prisma.$transaction(async (tx) => {
    const { count } = await tx.venueExpense.updateMany({
      where: { id, version: body.version },
      data: {
        category: body.category,
        amount: D(body.amount.toString()),
        note: body.note,
        updatedById: userId,
        version: { increment: 1 },
      },
    });
    if (count === 0) {
      const exists = await tx.venueExpense.findUnique({ where: { id }, select: { id: true } });
      throw exists ? expenseChanged() : expenseNotFound();
    }
    // Đọc lại trong cùng transaction: dòng vừa ghi đang bị khoá nên bản đọc là của chính request này
    return tx.venueExpense.findUniqueOrThrow({ where: { id }, select: itemSelect });
  });
  return toItem(row);
};

export const deleteExpense = async (id: number, { version }: DeleteQuery): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.venueExpense.deleteMany({ where: { id, version } });
    if (count === 1) return;
    const exists = await tx.venueExpense.findUnique({ where: { id }, select: { id: true } });
    throw exists ? expenseChanged() : expenseNotFound();
  });
};

export const markNoExpense = async (
  { month, venueId }: NoExpenseInput,
  userId: number,
): Promise<{ month: string; venueId: number; status: "NO_EXPENSE" }> => {
  const monthStart = monthDate(month);
  await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const venue = await tx.venue.findUnique({ where: { id: venueId }, select: { id: true } });
        if (!venue) throw venueNotFound();
        const items = await tx.venueExpense.count({ where: { venueId, month: monthStart } });
        if (items > 0) throw expenseMonthHasItems();
        // INSERT IGNORE: gọi lại hoặc hai request song song vẫn một dòng, không lỗi (idempotent)
        await tx.venueExpenseFreeMonth.createMany({
          data: [{ venueId, month: monthStart, markedById: userId }],
          skipDuplicates: true,
        });
      }),
    { label: "expenses.markNoExpense" },
  );
  return { month, venueId, status: "NO_EXPENSE" };
};

export const unmarkNoExpense = async ({ month, venueId }: NoExpenseInput): Promise<void> => {
  await prisma.venueExpenseFreeMonth.deleteMany({ where: { venueId, month: monthDate(month) } });
};

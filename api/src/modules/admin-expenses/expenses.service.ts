import { Prisma } from "../../generated/prisma/client";
import type { ExpenseCategory } from "../../generated/prisma/enums";
import { expenseCategoryIndex } from "../../lib/expenseCategory";
import { venueNotFound } from "../../lib/errors";
import { type DemoViewer, NOT_DEMO } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { fromDbDate, toDbDate, vietnamDateString } from "../../utils/time";
import { authorNameFor, noteFor } from "./expenses.demo";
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
const monthKeyOf = (d: Date): string => fromDbDate(d).slice(0, 7);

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

// `createdById` chỉ có khi cần che ghi chú theo người xem (E1); các route ghi không có người xem demo
const toItem = (
  r: ItemRow & { createdById?: number },
  viewer: DemoViewer = NOT_DEMO,
): ExpenseItem => ({
  id: r.id,
  category: r.category,
  amount: money(r.amount),
  note: noteFor(viewer, r.createdById ?? r.updatedBy.id, r.updatedBy.id, r.note),
  version: r.version,
  updatedAt: r.updatedAt.toISOString(),
  updatedBy: { id: r.updatedBy.id, name: authorNameFor(viewer, r.updatedBy.id, r.updatedBy.name) },
});

// Nhật ký thao tác ghi (review T-3): MỘT dòng có cấu trúc sau khi ghi thành công. Chỉ id và tháng;
// KHÔNG ghi `note` (văn bản tự do) và số tiền.
type ExpenseEvent =
  | "expense_created"
  | "expense_updated"
  | "expense_deleted"
  | "expense_no_expense_marked"
  | "expense_no_expense_unmarked";

const logExpense = (
  event: ExpenseEvent,
  userId: number,
  where: { expenseId: number | null; venueId: number; month: string },
) => logger.info({ event, userId, ...where }, event);

export type ExpenseStatus = "ENTERED" | "NO_EXPENSE" | "MISSING";

export const getExpenses = async (query: ListQuery, now: Date = new Date(), viewerId?: number) => {
  const viewer = viewerId === undefined ? NOT_DEMO : await loadDemoViewer(viewerId);
  const month = query.month ?? vietnamDateString(now).slice(0, 7);
  const { venueId } = query;
  if (venueId !== undefined) {
    const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
    if (!v) throw venueNotFound();
  }
  const where = { month: monthDate(month), ...(venueId === undefined ? {} : { venueId }) };
  const rows = await prisma.venueExpense.findMany({
    where,
    select: { ...itemSelect, venueId: true, createdById: true },
  });
  const free = await prisma.venueExpenseFreeMonth.findMany({ where, select: { venueId: true } });

  const itemsByVenue = new Map<number, ExpenseItem[]>();
  const sortedRows = [...rows].sort(
    (a, b) => expenseCategoryIndex(a.category) - expenseCategoryIndex(b.category) || a.id - b.id,
  );
  for (const r of sortedRows) {
    const list = itemsByVenue.get(r.venueId) ?? [];
    list.push(toItem(r, viewer));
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
  logExpense("expense_created", userId, {
    expenseId: row.id,
    venueId: body.venueId,
    month: body.month,
  });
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
    return tx.venueExpense.findUniqueOrThrow({
      where: { id },
      select: { ...itemSelect, venueId: true, month: true },
    });
  });
  logExpense("expense_updated", userId, {
    expenseId: id,
    venueId: row.venueId,
    month: monthKeyOf(row.month),
  });
  return toItem(row);
};

// Xoá khoản chi KÈM dấu "không có chi phí" của cùng cụm – tháng, trong cùng transaction (review G1).
// Sau một lần đua "đánh dấu" với "thêm khoản", cụm – tháng có thể vừa có khoản vừa còn dấu cũ; xoá khoản
// duy nhất mà giữ dấu thì cụm – tháng thành NO_EXPENSE và mất cảnh báo "chưa nhập chi phí".
export const deleteExpense = async (
  id: number,
  { version }: DeleteQuery,
  userId: number,
): Promise<void> => {
  const row = await prisma.$transaction(async (tx) => {
    const target = await tx.venueExpense.findUnique({
      where: { id },
      select: { venueId: true, month: true },
    });
    if (!target) throw expenseNotFound();
    const { count } = await tx.venueExpense.deleteMany({ where: { id, version } });
    if (count === 0) {
      const exists = await tx.venueExpense.findUnique({ where: { id }, select: { id: true } });
      throw exists ? expenseChanged() : expenseNotFound();
    }
    await tx.venueExpenseFreeMonth.deleteMany({
      where: { venueId: target.venueId, month: target.month },
    });
    return target;
  });
  logExpense("expense_deleted", userId, {
    expenseId: id,
    venueId: row.venueId,
    month: monthKeyOf(row.month),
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
  logExpense("expense_no_expense_marked", userId, { expenseId: null, venueId, month });
  return { month, venueId, status: "NO_EXPENSE" };
};

export const unmarkNoExpense = async (
  { month, venueId }: NoExpenseInput,
  userId: number,
): Promise<void> => {
  await prisma.venueExpenseFreeMonth.deleteMany({ where: { venueId, month: monthDate(month) } });
  logExpense("expense_no_expense_unmarked", userId, { expenseId: null, venueId, month });
};

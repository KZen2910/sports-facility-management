import type { Prisma } from "../../generated/prisma/client";
import { Role, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString, vietnamDateString, vietnamDayStartUtc } from "../../utils/time";
import { taskNotFound } from "./tasks.errors";
import { OPEN_LIMIT } from "./tasks.rules";
import type { AssigneeQuery, BoardQuery } from "./tasks.schema";
import {
  type AssigneeItem,
  type TaskView,
  assigneeSelect,
  taskSelect,
  toAssigneeItem,
  toTaskView,
} from "./tasks.view";

// Đọc bảng công việc (design tasks 2.4, 2.5, 2.12). Đọc thường, không khoá. Số câu SQL cố định
// (không N+1): mỗi findMany + include là một câu chính + vài câu IN (…) của Prisma.

const DAY_MS = 24 * 60 * 60_000;
export const ASSIGNEE_LIST_MAX = 200;
export const STAFF_DONE_DAYS = 7;

const OPEN_STATUSES = [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS] as const;
export const COLUMNS = [...OPEN_STATUSES, TaskStatus.DONE] as const;

type Columns<T> = Record<TaskStatus, T>;
const emptyColumns = <T>(make: () => T): Columns<T> => ({
  NEW: make(),
  ASSIGNED: make(),
  IN_PROGRESS: make(),
  DONE: make(),
});

// Bộ lọc AND của bảng (BR-10). Hạn: overdue loại việc Xong; today / next7 / none áp cả cột Xong
// (Q-QA-08). "Hôm nay" theo ngày VN của máy chủ.
export const boardFilter = (q: BoardQuery, now: Date): Prisma.TaskWhereInput[] => {
  const and: Prisma.TaskWhereInput[] = [];
  if (q.venueId === "none") and.push({ courtId: null, bookingId: null });
  else if (q.venueId !== undefined) {
    const venueId = q.venueId;
    and.push({
      OR: [{ court: { is: { venueId } } }, { booking: { is: { court: { is: { venueId } } } } }],
    });
  }
  if (q.assigneeId === "unassigned") and.push({ assigneeId: null });
  else if (q.assigneeId === "inactive") and.push({ assignee: { is: { isActive: false } } });
  else if (q.assigneeId !== undefined) and.push({ assigneeId: q.assigneeId });

  if (q.due === "overdue") {
    and.push({ dueAt: { lt: now }, status: { not: TaskStatus.DONE } });
  } else if (q.due === "today") {
    const today = vietnamDateString(now);
    and.push({
      dueAt: {
        gte: vietnamDayStartUtc(today),
        lt: vietnamDayStartUtc(addDaysToDateString(today, 1)),
      },
    });
  } else if (q.due === "next7") {
    and.push({ dueAt: { gte: now, lte: new Date(now.getTime() + 7 * DAY_MS) } });
  } else if (q.due === "none") {
    and.push({ dueAt: null });
  }
  return and;
};

export type Board = {
  data: {
    columns: Columns<TaskView[]>;
    counts: Columns<number>;
    openTotal: number;
    openLimit: number;
    doneLimit: number;
  };
  meta: { serverTime: string };
};

// GET /api/admin/tasks (2.4): 4 câu chính – (1) 3 cột mở theo (status, position, id); (2) cột Xong
// theo (completed_at DESC, id DESC) LIMIT doneLimit; (3) đếm theo cột có lọc; (4) việc chưa Xong
// KHÔNG lọc (cảnh báo gần giới hạn 500).
export const getBoard = async (q: BoardQuery, now = new Date()): Promise<Board> => {
  const filter = boardFilter(q, now);
  const [open, done, grouped, openTotal] = await Promise.all([
    prisma.task.findMany({
      where: { AND: [...filter, { status: { in: [...OPEN_STATUSES] } }] },
      select: taskSelect,
      orderBy: [{ status: "asc" }, { position: "asc" }, { id: "asc" }],
    }),
    prisma.task.findMany({
      where: { AND: [...filter, { status: TaskStatus.DONE }] },
      select: taskSelect,
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: q.doneLimit,
    }),
    prisma.task.groupBy({ by: ["status"], where: { AND: filter }, _count: { _all: true } }),
    prisma.task.count({ where: { status: { not: TaskStatus.DONE } } }),
  ]);

  const columns = emptyColumns<TaskView[]>(() => []);
  for (const row of [...open, ...done]) columns[row.status].push(toTaskView(row));
  const counts = emptyColumns(() => 0);
  for (const g of grouped) counts[g.status] = g._count._all;

  return {
    data: { columns, counts, openTotal, openLimit: OPEN_LIMIT, doneLimit: q.doneLimit },
    meta: { serverTime: now.toISOString() },
  };
};

// GET /api/admin/tasks/:id
export const getTask = async (id: number): Promise<TaskView> => {
  const row = await prisma.task.findUnique({ where: { id }, select: taskSelect });
  if (!row) throw taskNotFound();
  return toTaskView(row);
};

// GET /api/admin/tasks/assignees (2.5): Nhân viên ĐANG HOẠT ĐỘNG (+ thuộc cụm), name, id, ≤ 200.
// Không lọc theo chế độ demo (Q-QA-10).
export const listAssignees = async (q: AssigneeQuery): Promise<AssigneeItem[]> => {
  const rows = await prisma.user.findMany({
    where: {
      role: Role.STAFF,
      isActive: true,
      ...(q.venueId === undefined ? {} : { staffVenues: { some: { venueId: q.venueId } } }),
    },
    select: assigneeSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: ASSIGNEE_LIST_MAX,
  });
  return rows.map(toAssigneeItem);
};

export type MyTasks = {
  data: { ASSIGNED: TaskView[]; IN_PROGRESS: TaskView[]; DONE: TaskView[] };
  meta: { serverTime: string };
};

// GET /api/staff/tasks (2.12): theo NGƯỜI LÀM (không theo staff_venues – bị gỡ cụm vẫn thấy, Q4);
// Đã giao / Đang làm theo (position, id); Xong trong 7 ngày (≥ now − 7 ngày), mới xong trước.
export const getMyTasks = async (userId: number, now = new Date()): Promise<MyTasks> => {
  const rows = await prisma.task.findMany({
    where: {
      assigneeId: userId,
      OR: [
        { status: { in: [TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS] } },
        {
          status: TaskStatus.DONE,
          completedAt: { gte: new Date(now.getTime() - STAFF_DONE_DAYS * DAY_MS) },
        },
      ],
    },
    select: taskSelect,
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const data: MyTasks["data"] = { ASSIGNED: [], IN_PROGRESS: [], DONE: [] };
  for (const row of rows) {
    if (row.status !== TaskStatus.NEW) data[row.status].push(toTaskView(row));
  }
  data.DONE.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "") || b.id - a.id);
  return { data, meta: { serverTime: now.toISOString() } };
};

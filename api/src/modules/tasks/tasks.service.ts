import type { Prisma } from "../../generated/prisma/client";
import { Role, TaskStatus } from "../../generated/prisma/enums";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString, vietnamDateString, vietnamDayStartUtc } from "../../utils/time";
import { taskNotFound } from "./tasks.errors";
import { OPEN_LIMIT } from "./tasks.rules";
import type { AssigneeQuery, BoardQuery } from "./tasks.schema";
import {
  type AssigneeItem,
  type BoardTaskView,
  type TaskView,
  assigneeSelect,
  boardTaskSelect,
  taskSelect,
  toAssigneeItem,
  toBoardTaskView,
  toTaskView,
} from "./tasks.view";

// Đọc bảng công việc (design tasks 2.4, 2.5, 2.12). Đọc thường, không khoá. Số câu SQL cố định
// (không N+1): mỗi findMany + include là một câu chính + vài câu IN (…) của Prisma.

const DAY_MS = 24 * 60 * 60_000;
export const ASSIGNEE_LIST_MAX = 200;
export const STAFF_DONE_DAYS = 7;
// Cột Xong của Việc của tôi: tối đa 50 việc mới xong nhất trong 7 ngày (review bảo mật M-1)
export const STAFF_DONE_LIMIT = 50;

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
// Điều kiện theo cụm sân (một phần của bộ lọc bảng; báo cáo ngày MCP dùng riêng, không cần BoardQuery)
export const venueTaskFilter = (venueId: number | "none" | undefined): Prisma.TaskWhereInput[] => {
  if (venueId === "none") return [{ courtId: null, bookingId: null }];
  if (venueId === undefined) return [];
  return [
    {
      OR: [{ court: { is: { venueId } } }, { booking: { is: { court: { is: { venueId } } } } }],
    },
  ];
};

export const boardFilter = (q: BoardQuery, now: Date): Prisma.TaskWhereInput[] => {
  const and: Prisma.TaskWhereInput[] = [...venueTaskFilter(q.venueId)];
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
    columns: Columns<BoardTaskView[]>;
    counts: Columns<number>;
    openTotal: number;
    openLimit: number;
    doneLimit: number;
  };
  meta: { serverTime: string };
};

// GET /api/admin/tasks (2.4): thẻ KHÔNG có mô tả (L-5). 4 câu chính – (1) 3 cột mở theo (status, position, id); (2) cột Xong
// theo (completed_at DESC, id DESC) LIMIT doneLimit; (3) đếm theo cột có lọc; (4) việc chưa Xong
// KHÔNG lọc (cảnh báo gần giới hạn 500).
export const getBoard = async (q: BoardQuery, now = new Date()): Promise<Board> => {
  const filter = boardFilter(q, now);
  const [open, done, grouped, openTotal] = await Promise.all([
    prisma.task.findMany({
      where: { AND: [...filter, { status: { in: [...OPEN_STATUSES] } }] },
      select: boardTaskSelect,
      orderBy: [{ status: "asc" }, { position: "asc" }, { id: "asc" }],
    }),
    prisma.task.findMany({
      where: { AND: [...filter, { status: TaskStatus.DONE }] },
      select: boardTaskSelect,
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: q.doneLimit,
    }),
    prisma.task.groupBy({ by: ["status"], where: { AND: filter }, _count: { _all: true } }),
    prisma.task.count({ where: { status: { not: TaskStatus.DONE } } }),
  ]);

  const columns = emptyColumns<BoardTaskView[]>(() => []);
  for (const row of [...open, ...done]) columns[row.status].push(toBoardTaskView(row));
  const counts = emptyColumns(() => 0);
  for (const g of grouped) counts[g.status] = g._count._all;

  return {
    data: { columns, counts, openTotal, openLimit: OPEN_LIMIT, doneLimit: q.doneLimit },
    meta: { serverTime: now.toISOString() },
  };
};

// GET /api/admin/tasks/:id – mô tả theo người xem (demo: M-3)
export const getTask = async (id: number, viewerId: number): Promise<TaskView> => {
  const viewer = await loadDemoViewer(viewerId);
  const row = await prisma.task.findUnique({ where: { id }, select: taskSelect });
  if (!row) throw taskNotFound();
  return toTaskView(row, viewer);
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
  data: {
    ASSIGNED: TaskView[];
    IN_PROGRESS: TaskView[];
    DONE: TaskView[];
    // Tổng số việc Xong trong 7 ngày (web hiện "còn n việc" khi > DONE.length) và trần cột Xong
    doneTotal: number;
    doneLimit: number;
  };
  meta: { serverTime: string };
};

// GET /api/staff/tasks (2.12): theo NGƯỜI LÀM (không theo staff_venues – bị gỡ cụm vẫn thấy, Q4).
// 3 câu chính: (1) Đã giao / Đang làm theo (position, id); (2) Xong trong 7 ngày (≥ now − 7 ngày)
// theo (completed_at DESC, id DESC) LIMIT 50 (M-1); (3) đếm Xong trong 7 ngày. Mô tả theo người xem
// (demo: M-3; loadDemoViewer 0 câu khi tắt demo).
export const getMyTasks = async (userId: number, now = new Date()): Promise<MyTasks> => {
  const viewer = await loadDemoViewer(userId);
  const doneWhere: Prisma.TaskWhereInput = {
    assigneeId: userId,
    status: TaskStatus.DONE,
    completedAt: { gte: new Date(now.getTime() - STAFF_DONE_DAYS * DAY_MS) },
  };
  const [open, done, doneTotal] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: userId, status: { in: [TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS] } },
      select: taskSelect,
      orderBy: [{ position: "asc" }, { id: "asc" }],
    }),
    prisma.task.findMany({
      where: doneWhere,
      select: taskSelect,
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: STAFF_DONE_LIMIT,
    }),
    prisma.task.count({ where: doneWhere }),
  ]);
  const data: MyTasks["data"] = {
    ASSIGNED: [],
    IN_PROGRESS: [],
    DONE: done.map((row) => toTaskView(row, viewer)),
    doneTotal,
    doneLimit: STAFF_DONE_LIMIT,
  };
  for (const row of open) {
    if (row.status === TaskStatus.ASSIGNED || row.status === TaskStatus.IN_PROGRESS) {
      data[row.status].push(toTaskView(row, viewer));
    }
  }
  return { data, meta: { serverTime: now.toISOString() } };
};

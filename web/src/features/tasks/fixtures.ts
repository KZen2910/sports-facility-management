import { toBoardTask } from "./board-order";
import type {
  Assignee,
  BoardData,
  BoardResponse,
  BoardTaskView,
  TaskColumns,
  TaskStatus,
  TaskView,
} from "./types";

// Dữ liệu mẫu cho test /admin/tasks, /staff/tasks (tasks TC-150..TC-163).

export const SERVER_TIME = "2026-11-24T08:30:00.000Z"; // 15:30 VN Thứ Ba 24/11/2026

export const task = (overrides: Partial<TaskView> = {}): TaskView => ({
  id: 7,
  title: "Thay lưới sân 2",
  description: null,
  descriptionHidden: false,
  status: "ASSIGNED",
  version: 3,
  dueAt: null,
  completedAt: null,
  createdAt: "2026-11-20T03:00:00.000Z",
  updatedAt: "2026-11-20T03:00:00.000Z",
  createdBy: { id: 1, name: "Quản lý Demo" },
  assignee: { id: 5, name: "Trần Văn Bình", isActive: true },
  attachment: {
    type: "COURT",
    court: { id: 4, name: "Sân 2", isActive: true },
    venue: { id: 2, name: "Sao Mai", isActive: true },
  },
  ...overrides,
});

export const emptyColumns = (): TaskColumns => ({
  NEW: [],
  ASSIGNED: [],
  IN_PROGRESS: [],
  DONE: [],
});

/** Thẻ bảng (không mô tả – như `GET /api/admin/tasks`, L-5). */
export const card = (overrides: Partial<TaskView> = {}): BoardTaskView =>
  toBoardTask(task(overrides));

/** Bảng từ danh sách việc (cột theo `status`, thứ tự theo mảng; bỏ mô tả như API). */
export function board(
  tasks: Array<TaskView | BoardTaskView>,
  overrides: Partial<BoardData> = {},
): BoardData {
  const columns = emptyColumns();
  for (const t of tasks) columns[t.status].push(toBoardTask(t));
  const counts = Object.fromEntries(
    Object.entries(columns).map(([k, v]) => [k, v.length]),
  ) as Record<TaskStatus, number>;
  return { columns, counts, openTotal: 0, openLimit: 500, doneLimit: 20, ...overrides };
}

export const boardResponse = (data: BoardData, serverTime = SERVER_TIME): BoardResponse => ({
  data,
  meta: { serverTime },
});

/** Bảng mẫu: Mới 1 (chưa giao), Đã giao 3, Đang làm 1, Xong 1. */
export const sampleTasks = (): TaskView[] => [
  task({ id: 1, title: "Thay bóng đèn", status: "NEW", assignee: null, attachment: null }),
  task({ id: 7, title: "Thay lưới sân 2" }),
  task({ id: 8, title: "Dọn Sân 1" }),
  task({ id: 9, title: "Kiểm tra đèn" }),
  task({ id: 12, title: "Bơm bóng", status: "IN_PROGRESS" }),
  task({ id: 20, title: "Dọn kho", status: "DONE", completedAt: "2026-11-24T06:00:00.000Z" }),
];

export const ASSIGNEES: Assignee[] = [
  { id: 5, name: "Trần Văn Bình", venues: [{ id: 2, name: "Sao Mai" }] },
  { id: 6, name: "Phạm Minh Đức", venues: [{ id: 2, name: "Sao Mai" }] },
];

export const json = (status: number, body: unknown): Response =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const apiError = (status: number, code: string, details?: unknown): Response =>
  json(status, { error: { code, message: "x", ...(details ? { details } : {}) } });

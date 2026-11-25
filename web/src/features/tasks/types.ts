import type { ServerMeta } from "@/features/admin-bookings/types";

// Dữ liệu của /api/admin/tasks và /api/staff/tasks (design tasks 2.3–2.13). Thời điểm là ISO UTC
// (hiển thị giờ VN qua lib/format). Không có tên / liên hệ khách của đơn gắn kèm (BR-05), không có
// `position` (thứ tự = thứ tự trong mảng). Chỉ là khai báo, không được kiểm tra lúc chạy.

export const TASK_STATUSES = ["NEW", "ASSIGNED", "IN_PROGRESS", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Nhãn cột dùng ở mọi nơi (tiêu đề cột, tab, menu, câu đọc màn hình – TC-150, TC-189). */
export const COLUMN_LABELS: Readonly<Record<TaskStatus, string>> = {
  NEW: "Mới",
  ASSIGNED: "Đã giao",
  IN_PROGRESS: "Đang làm",
  DONE: "Xong",
};

export const isTaskStatus = (value: string): value is TaskStatus =>
  (TASK_STATUSES as readonly string[]).includes(value);

export type Ref = { id: number; name: string; isActive: boolean };

export type TaskAttachment =
  | { type: "COURT"; court: Ref; venue: Ref }
  | {
      type: "BOOKING";
      booking: { id: number; startAt: string; endAt: string; cancelled: boolean };
      court: Ref;
      venue: Ref;
    };

/** Thẻ trên bảng (`GET /api/admin/tasks` `columns.*[]`): không có mô tả (L-5). */
export type BoardTaskView = {
  id: number;
  title: string;
  status: TaskStatus;
  version: number;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: number; name: string };
  assignee: Ref | null;
  attachment: TaskAttachment | null;
};

/**
 * Một việc đầy đủ (GET /:id, response tạo / sửa / kéo / chuyển bước, Việc của tôi). `descriptionHidden`
 * = người xem demo không được thấy mô tả (M-3) → `description: null`; khi đó KHÔNG gửi `description`
 * lúc lưu (gửi sẽ ghi đè mô tả thật).
 */
export type TaskView = BoardTaskView & {
  description: string | null;
  descriptionHidden: boolean;
};

export type TaskColumns = Record<TaskStatus, BoardTaskView[]>;

export type BoardData = {
  columns: TaskColumns;
  /** Số việc mỗi cột theo bộ lọc (cột Xong: tổng, có thể lớn hơn số thẻ đang hiện). */
  counts: Record<TaskStatus, number>;
  /** Số việc chưa Xong, KHÔNG theo bộ lọc (giới hạn 500, BR-11). */
  openTotal: number;
  openLimit: number;
  doneLimit: number;
};

export type BoardResponse = { data: BoardData; meta: ServerMeta };

export type TaskResponse = { data: TaskView };

/** Một dòng của GET /api/admin/tasks/assignees (không email / SĐT). */
export type Assignee = { id: number; name: string; venues: Array<{ id: number; name: string }> };

export type AssigneesResponse = { data: Assignee[] };

export const STAFF_STATUSES = ["ASSIGNED", "IN_PROGRESS", "DONE"] as const;
export type StaffTaskStatus = (typeof STAFF_STATUSES)[number];

export type MyTasksData = Record<StaffTaskStatus, TaskView[]> & {
  /** Tổng việc Xong trong 7 ngày (nhóm DONE chỉ trả tối đa `doneLimit` việc mới nhất – M-1). */
  doneTotal: number;
  doneLimit: number;
};

export type MyTasksResponse = { data: MyTasksData; meta: ServerMeta };

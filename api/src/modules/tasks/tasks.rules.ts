import type { AppError } from "../../lib/errors";
import type { DemoViewer } from "../../lib/demoViewer";
import { TaskStatus } from "../../generated/prisma/enums";
import {
  TASK_MESSAGES,
  assigneeRequired,
  fieldError,
  taskChanged,
  taskDemoReadonly,
  taskNotFound,
  transitionInvalid,
} from "./tasks.errors";

// Luật nghiệp vụ của bảng công việc (design tasks 2.6–2.13). Hàm THUẦN: không đọc DB, không đọc
// đồng hồ (nhận `now`). Service gọi theo thứ tự lỗi chung (design 2.11, Q-QA-02):
//   404 → 403 demo → 409 (classifyTaskWrite) → 400 phụ thuộc dữ liệu → 422 (plan* + service).
// Bất biến giữ ở đây (MySQL cấm CHECK trên cột có hành động khoá ngoại):
//   status = NEW ⇔ assigneeId = null;  status = DONE ⇔ completedAt ≠ null.

export const OPEN_LIMIT = 500;
// Chế độ demo: việc chưa Xong do tài khoản seed tạo (review bảo mật M-2)
export const DEMO_OPEN_LIMIT = 50;
export const DUE_MAX_DAYS = 90;
const DAY_MS = 24 * 60 * 60_000;

export type TaskState = {
  id: number;
  status: TaskStatus;
  assigneeId: number | null;
  createdById: number;
  courtId: number | null;
  bookingId: number | null;
  dueAt: Date | null;
  completedAt: Date | null;
  version: number;
};

// ----- Hạn (2.9) -----
// Gửi đúng thời điểm đang lưu → hợp lệ (không kiểm lại hạn cũ đã quá). Còn lại: phải sau `now`
// và không xa quá 90 ngày. Bước 15 phút kiểm ở schema.
export const validateDue = (due: Date, now: Date, previous?: Date | null): AppError | null => {
  if (previous && previous.getTime() === due.getTime()) return null;
  if (due.getTime() <= now.getTime()) return fieldError("dueAt", TASK_MESSAGES.dueInPast);
  if (due.getTime() > now.getTime() + DUE_MAX_DAYS * DAY_MS) {
    return fieldError("dueAt", TASK_MESSAGES.dueTooFar);
  }
  return null;
};

// ----- Demo (2.10, Q11, Q-QA-01) -----
// Quản lý demo chỉ ghi việc do tài khoản seed tạo VÀ có người làm hiện tại là seed (hoặc chưa giao),
// và chỉ giao cho tài khoản seed. Chế độ demo tắt / người xem không phải demo → luôn hợp lệ.
export const demoTaskViolation = (
  viewer: DemoViewer,
  {
    task,
    newAssigneeId,
  }: {
    task?: { createdById: number; assigneeId: number | null };
    newAssigneeId?: number | null;
  },
): boolean => {
  if (!viewer.isDemo) return false;
  const seed = viewer.seedUserIds;
  if (task && !seed.has(task.createdById)) return true;
  if (task && task.assigneeId !== null && !seed.has(task.assigneeId)) return true;
  return newAssigneeId !== undefined && newAssigneeId !== null && !seed.has(newAssigneeId);
};

// ----- Thứ tự lỗi chung bước 6–8 (2.11) -----
// versionMatches = null: thao tác không kiểm phiên bản (đổi thứ tự cùng cột, Xong → Xong).
export const classifyTaskWrite = (facts: {
  found: boolean;
  demoViolation: boolean;
  versionMatches: boolean | null;
}): AppError | null => {
  if (!facts.found) return taskNotFound();
  if (facts.demoViolation) return taskDemoReadonly();
  if (facts.versionMatches === false) return taskChanged();
  return null;
};

// Những gì service còn phải kiểm bằng DB (đọc thường, theo thứ tự): giới hạn 500 → gắn kèm → người làm
export type AttachmentInput = { courtId: number | null; bookingId: number | null };
export type AssigneeCheck = {
  assigneeId: number;
  // Cụm dùng để kiểm: của gắn kèm MỚI (vừa đổi) hay gắn kèm HIỆN TẠI
  venueOf: "new" | "current";
};

export type TaskData = {
  title?: string;
  description?: string | null;
  courtId?: number | null;
  bookingId?: number | null;
  dueAt?: Date | null;
  assigneeId?: number | null;
  status?: TaskStatus;
  completedAt?: Date | null;
};

// ----- Tạo (2.6) -----
export type CreateInput = {
  title: string;
  description?: string | null;
  courtId?: number | null;
  bookingId?: number | null;
  dueAt?: Date | null;
  assigneeId?: number | null;
};

export type CreatePlan = {
  data: Required<Omit<TaskData, "completedAt">> & { status: TaskStatus };
  attachment: AttachmentInput | null;
  assigneeCheck: AssigneeCheck | null;
};

export const planCreate = (input: CreateInput, now: Date): CreatePlan => {
  const dueAt = input.dueAt ?? null;
  if (dueAt) {
    const err = validateDue(dueAt, now);
    if (err) throw err;
  }
  const courtId = input.courtId ?? null;
  const bookingId = input.bookingId ?? null;
  const assigneeId = input.assigneeId ?? null;
  return {
    data: {
      title: input.title,
      description: input.description ?? null,
      courtId,
      bookingId,
      dueAt,
      assigneeId,
      // Có người làm → đầu Đã giao, không → đầu Mới (AC-02.1, AC-02.2)
      status: assigneeId === null ? TaskStatus.NEW : TaskStatus.ASSIGNED,
    },
    attachment: courtId === null && bookingId === null ? null : { courtId, bookingId },
    assigneeCheck: assigneeId === null ? null : { assigneeId, venueOf: "new" },
  };
};

// ----- Sửa / giao (2.7) -----
export type UpdateInput = Omit<CreateInput, "title"> & { title?: string };

export type UpdatePlan = {
  data: TaskData;
  // Đổi người làm → đưa lên đầu cột đích (status mới)
  moveToTop: boolean;
  leavesDone: boolean;
  // Gắn kèm MỚI cần kiểm (null = không đổi gắn kèm)
  attachment: AttachmentInput | null;
  assigneeCheck: AssigneeCheck | null;
};

export const planUpdate = (current: TaskState, input: UpdateInput, now: Date): UpdatePlan => {
  const data: TaskData = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;

  // Hạn: vắng → giữ; null → bỏ hạn; gửi lại đúng giá trị cũ → không kiểm lại (BR-08)
  if (input.dueAt !== undefined) {
    if (input.dueAt !== null) {
      const err = validateDue(input.dueAt, now, current.dueAt);
      if (err) throw err;
    }
    data.dueAt = input.dueAt;
  }

  // Gắn kèm: gửi một trong hai → thay CẢ gắn kèm (trường còn lại = null); cả hai vắng → giữ
  let attachment: AttachmentInput | null = null;
  if (input.courtId !== undefined || input.bookingId !== undefined) {
    const next = { courtId: input.courtId ?? null, bookingId: input.bookingId ?? null };
    if (next.courtId !== current.courtId || next.bookingId !== current.bookingId) {
      data.courtId = next.courtId;
      data.bookingId = next.bookingId;
      if (next.courtId !== null || next.bookingId !== null) attachment = next;
    }
  }
  const attachmentChanged = data.courtId !== undefined;
  const venueOf = attachmentChanged ? "new" : "current";

  let moveToTop = false;
  let leavesDone = false;
  let assigneeCheck: AssigneeCheck | null = null;
  const assigneeChanged = input.assigneeId !== undefined && input.assigneeId !== current.assigneeId;
  if (assigneeChanged) {
    const next = input.assigneeId ?? null;
    data.assigneeId = next;
    // Giao / đổi người → đầu Đã giao; bỏ giao → đầu Mới; luôn xoá giờ xong (BR-02, TL-14)
    data.status = next === null ? TaskStatus.NEW : TaskStatus.ASSIGNED;
    data.completedAt = null;
    moveToTop = true;
    leavesDone = current.status === TaskStatus.DONE;
    if (next !== null) assigneeCheck = { assigneeId: next, venueOf };
  } else if (attachment !== null && current.assigneeId !== null) {
    // Đổi sang gắn kèm MỚI mà giữ người làm → kiểm lại người làm với cụm mới (TL-6). A → A / không
    // gửi người làm và không đổi gắn kèm → KHÔNG kiểm lại (Q-QA-03). Bỏ gắn kèm (sân / đơn → null)
    // không thêm ràng buộc cụm nào → KHÔNG kiểm người làm (gợi ý review 2: người làm vừa ngừng hoạt
    // động vẫn bỏ gắn được).
    assigneeCheck = { assigneeId: current.assigneeId, venueOf };
  }

  return { data, moveToTop, leavesDone, attachment, assigneeCheck };
};

// PATCH không có thay đổi thật (gợi ý review 3): mọi trường trong kế hoạch đều bằng giá trị đang lưu
// (vd gửi lại đúng tiêu đề / mô tả / hạn cũ) → service không ghi, không tăng version, trả việc hiện
// tại. planUpdate đã bỏ gắn kèm / người làm không đổi khỏi `data`; ở đây so nốt tiêu đề, mô tả, hạn.
const sameValue = (a: unknown, b: unknown): boolean =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

export const isNoopUpdate = (
  current: TaskState & { title: string; description: string | null },
  data: TaskData,
): boolean =>
  (Object.keys(data) as Array<keyof TaskData>).every(
    (k) => data[k] === undefined || sameValue(data[k], current[k]),
  );

// ----- Kéo thả (2.8) -----
export type MoveInput = {
  version: number;
  status: TaskStatus;
  afterId: number | null;
  // undefined = không gửi
  assigneeId?: number | null;
};

export type MovePlan =
  // Xong → Xong: không đổi gì (Q-QA-05)
  | { kind: "noop" }
  // Cùng cột: chỉ đổi thứ tự, bỏ qua và không tăng version (Q6)
  | { kind: "reorder"; status: TaskStatus; afterId: number | null }
  | {
      kind: "change";
      status: TaskStatus;
      // Đích là Xong: luôn đầu cột theo giờ xong, không dùng afterId (TL-1)
      afterId: number | null;
      data: TaskData;
      leavesDone: boolean;
      assigneeCheck: AssigneeCheck | null;
    };

export const planMove = (current: TaskState, input: MoveInput, now: Date): MovePlan => {
  const target = input.status;
  if (current.status === TaskStatus.DONE && target === TaskStatus.DONE) return { kind: "noop" };

  if (target === current.status) {
    if (input.assigneeId !== undefined) {
      throw fieldError("assigneeId", TASK_MESSAGES.useAssigneeField);
    }
    return { kind: "reorder", status: target, afterId: input.afterId };
  }

  // Khác cột: kiểm phiên bản (AC-04.8)
  if (input.version !== current.version) throw taskChanged();

  const data: TaskData = { status: target };
  let assigneeCheck: AssigneeCheck | null = null;
  if (target === TaskStatus.NEW) {
    // Về Mới → bỏ người làm (AC-04.3); gửi kèm assigneeId đã bị chặn 400 ở schema (Q-QA-06)
    data.assigneeId = null;
  } else if (current.assigneeId === null) {
    // Rời Mới khi chưa có người làm → bắt buộc chọn người (AC-04.2)
    if (input.assigneeId === undefined || input.assigneeId === null) throw assigneeRequired();
    data.assigneeId = input.assigneeId;
    assigneeCheck = { assigneeId: input.assigneeId, venueOf: "current" };
  } else if (input.assigneeId !== undefined && input.assigneeId !== current.assigneeId) {
    // Đã có người làm mà gửi người khác: đổi người dùng PATCH (400 phụ thuộc dữ liệu, trước 422)
    throw fieldError("assigneeId", TASK_MESSAGES.useAssigneeField);
  }

  data.completedAt = target === TaskStatus.DONE ? now : null;
  return {
    kind: "change",
    status: target,
    afterId: target === TaskStatus.DONE ? null : input.afterId,
    data,
    leavesDone: current.status === TaskStatus.DONE,
    assigneeCheck,
  };
};

// ----- Nhân viên chuyển một bước (2.13, Q1, Q-QA-13) -----
const STAFF_STEPS: ReadonlyArray<readonly [TaskStatus, TaskStatus]> = [
  [TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS], // Bắt đầu
  [TaskStatus.IN_PROGRESS, TaskStatus.DONE], // Hoàn thành
  [TaskStatus.IN_PROGRESS, TaskStatus.ASSIGNED], // Hoàn tác
  [TaskStatus.DONE, TaskStatus.IN_PROGRESS], // Hoàn tác
];

// Chỉ 4 bước liền kề; mọi bước khác (gồm cùng trạng thái, nhảy bước, về Mới) → false
export const staffTransition = (from: TaskStatus, to: TaskStatus): boolean =>
  STAFF_STEPS.some(([a, b]) => a === from && b === to);

export type TransitionPlan = { status: TaskStatus; data: TaskData; leavesDone: boolean };

export const planTransition = (
  current: TaskState,
  input: { version: number; status: TaskStatus },
  now: Date,
): TransitionPlan => {
  if (input.version !== current.version) throw taskChanged();
  if (!staffTransition(current.status, input.status)) throw transitionInvalid();
  return {
    status: input.status,
    data: {
      status: input.status,
      completedAt: input.status === TaskStatus.DONE ? now : null,
    },
    leavesDone: current.status === TaskStatus.DONE,
  };
};

// Áp kế hoạch lên trạng thái (dùng cho test bất biến và đọc lại trong service)
export const applyData = (current: TaskState, data: TaskData): TaskState => ({
  ...current,
  ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
});

// Bất biến của một việc (test)
export const invariantHolds = (t: Pick<TaskState, "status" | "assigneeId" | "completedAt">) =>
  (t.status === TaskStatus.NEW) === (t.assigneeId === null) &&
  (t.status === TaskStatus.DONE) === (t.completedAt !== null);

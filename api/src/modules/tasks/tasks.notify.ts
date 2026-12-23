// Quyết định có tạo thông báo cho việc hay không (design notification-center 2.7). Hàm thuần, không
// đọc DB. `before` = null khi tạo mới.

export type TaskSnapshot = { assigneeId: number | null; title: string; dueAt: Date | null };

export type TaskChange = {
  type: "TASK_ASSIGNED" | "TASK_UPDATED";
  taskId: number;
  recipientId: number;
  title: string;
  dueAt: Date | null;
};

const sameTime = (a: Date | null, b: Date | null): boolean =>
  a === null || b === null ? a === b : a.getTime() === b.getTime();

export const taskChangeOf = (
  before: TaskSnapshot | null,
  after: TaskSnapshot & { id: number },
  actorId: number,
): TaskChange | null => {
  const recipientId = after.assigneeId;
  // Không người làm, hoặc người làm là chính người thao tác (BR-02): không tạo
  if (recipientId === null || recipientId === actorId) return null;
  const base = { taskId: after.id, recipientId, title: after.title, dueAt: after.dueAt };
  // Người làm cũ không nhận gì khi việc chuyển đi (Q6); chỉ người làm mới nhận
  if (before === null || before.assigneeId !== recipientId) {
    return { type: "TASK_ASSIGNED", ...base };
  }
  if (before.title !== after.title || !sameTime(before.dueAt, after.dueAt)) {
    return { type: "TASK_UPDATED", ...base };
  }
  return null;
};

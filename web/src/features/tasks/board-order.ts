import {
  TASK_STATUSES,
  isTaskStatus,
  type BoardData,
  type BoardTaskView,
  type TaskColumns,
  type TaskStatus,
  type TaskView,
} from "./types";

// Thứ tự thẻ trên bảng (design 4.2, BR-06). Hàm THUẦN trên dữ liệu bảng, dùng cho:
//   - kéo thả: `moveTaskLocal` (onDragOver, state cục bộ) → `computeDrop` (onDragEnd → body move);
//   - cập nhật lạc quan: `applyMove` (đặt thẻ vào đúng chỗ máy chủ sẽ đặt), `replaceTask`;
//   - menu "⋯": `moveUpAfterId`, `moveDownAfterId` (→ afterId của "Lên trên" / "Xuống dưới").
// Quy tắc máy chủ: afterId = thẻ NGAY TRÊN chỗ thả, null = đầu cột; afterId không nằm trong cột đích
// → đầu cột (TL-13); cột Xong luôn đầu cột (TL-1).

export type DragId = string | number;

/** id droppable của một cột (khác id thẻ là số). */
export const columnDragId = (status: TaskStatus): string => `column-${status}`;

export const statusOfColumnId = (id: DragId): TaskStatus | null => {
  if (typeof id !== "string" || !id.startsWith("column-")) return null;
  const status = id.slice("column-".length);
  return isTaskStatus(status) ? status : null;
};

export type Location = { status: TaskStatus; index: number };

export function locate(columns: TaskColumns, id: number): Location | null {
  for (const status of TASK_STATUSES) {
    const index = columns[status].findIndex((t) => t.id === id);
    if (index >= 0) return { status, index };
  }
  return null;
}

export const findTask = (columns: TaskColumns, id: number): BoardTaskView | null => {
  const at = locate(columns, id);
  return at ? columns[at.status][at.index] : null;
};

/**
 * Di chuyển thẻ trong state cục bộ khi đang kéo (onDragOver). `overId` là thẻ (số) hoặc cột.
 * Cùng cột → đổi chỗ với thẻ dưới con trỏ; sang cột khác → chèn vào chỗ thẻ dưới con trỏ (`below`:
 * thẻ đang kéo đã ở nửa dưới thẻ đó → chèn SAU nó), hoặc cuối cột khi thả vào vùng trống của cột.
 * Không đổi → trả lại đúng object cũ.
 */
export function moveTaskLocal(
  columns: TaskColumns,
  activeId: number,
  overId: DragId,
  below = false,
): TaskColumns {
  const from = locate(columns, activeId);
  if (!from || overId === activeId) return columns;
  const overColumn = statusOfColumnId(overId);
  let to: Location | null;
  if (overColumn) {
    if (overColumn === from.status) return columns;
    to = { status: overColumn, index: columns[overColumn].length };
  } else {
    to = typeof overId === "number" ? locate(columns, overId) : null;
    if (!to) return columns;
    if (below && to.status !== from.status) to = { ...to, index: to.index + 1 };
  }
  if (to.status === from.status && to.index === from.index) return columns;
  const task = columns[from.status][from.index];
  const next: TaskColumns = { ...columns, [from.status]: [...columns[from.status]] };
  next[from.status].splice(from.index, 1);
  if (to.status !== from.status) next[to.status] = [...columns[to.status]];
  next[to.status].splice(to.index, 0, { ...task, status: to.status });
  return next;
}

/** Vị trí đích của thẻ theo state cục bộ sau khi kéo: { cột, afterId } (cột Xong: luôn đầu). */
export function computeDrop(
  columns: TaskColumns,
  activeId: number,
): { status: TaskStatus; afterId: number | null } | null {
  const at = locate(columns, activeId);
  if (!at) return null;
  if (at.status === "DONE" || at.index === 0) return { status: at.status, afterId: null };
  return { status: at.status, afterId: columns[at.status][at.index - 1].id };
}

/** afterId hiện tại của thẻ trong bảng (để biết thả có về đúng chỗ cũ không). */
export function currentAfterId(columns: TaskColumns, id: number): number | null {
  const at = locate(columns, id);
  if (!at || at.index === 0) return null;
  return columns[at.status][at.index - 1].id;
}

/** "Lên trên": afterId = thẻ trên-trên (null = lên đầu); thẻ đầu cột / cột Xong → undefined. */
export function moveUpAfterId(columns: TaskColumns, id: number): number | null | undefined {
  const at = locate(columns, id);
  if (!at || at.status === "DONE" || at.index === 0) return undefined;
  return at.index === 1 ? null : columns[at.status][at.index - 2].id;
}

/** "Xuống dưới": afterId = thẻ ngay dưới; thẻ cuối cột / cột Xong → undefined. */
export function moveDownAfterId(columns: TaskColumns, id: number): number | undefined {
  const at = locate(columns, id);
  if (!at || at.status === "DONE") return undefined;
  const below = columns[at.status][at.index + 1];
  return below ? below.id : undefined;
}

export type MovePatch = {
  status: TaskStatus;
  afterId: number | null;
  assignee?: BoardTaskView["assignee"];
};

/**
 * Đặt thẻ vào chỗ máy chủ sẽ đặt (cập nhật lạc quan): bỏ khỏi cột cũ, chèn sau `afterId` trong cột
 * đích (không có / cột Xong → đầu cột). Về Mới → bỏ người làm; có `assignee` → gán. Cập nhật `counts`.
 */
export function applyMove(board: BoardData, id: number, patch: MovePatch): BoardData {
  const from = locate(board.columns, id);
  if (!from) return board;
  const task = board.columns[from.status][from.index];
  const moved: BoardTaskView = {
    ...task,
    status: patch.status,
    assignee:
      patch.status === "NEW" ? null : patch.assignee !== undefined ? patch.assignee : task.assignee,
  };
  const columns: TaskColumns = { ...board.columns };
  columns[from.status] = board.columns[from.status].filter((t) => t.id !== id);
  const target =
    from.status === patch.status ? columns[from.status] : [...board.columns[patch.status]];
  const afterIndex =
    patch.status === "DONE" || patch.afterId === null
      ? -1
      : target.findIndex((t) => t.id === patch.afterId);
  target.splice(afterIndex + 1, 0, moved);
  columns[patch.status] = target;
  const counts = { ...board.counts };
  if (from.status !== patch.status) {
    counts[from.status] = Math.max(0, counts[from.status] - 1);
    counts[patch.status] += 1;
  }
  return { ...board, columns, counts };
}

/** Thẻ bảng từ TaskView đầy đủ: bỏ mô tả (bảng không giữ mô tả – L-5). */
export function toBoardTask(task: BoardTaskView | TaskView): BoardTaskView {
  if (!("description" in task)) return task;
  const { description: _description, descriptionHidden: _hidden, ...card } = task;
  return card;
}

/** Thay dữ liệu thẻ (TaskView máy chủ trả về) mà giữ chỗ của nó; không có → giữ nguyên. */
export function replaceTask(board: BoardData, task: BoardTaskView | TaskView): BoardData {
  const at = locate(board.columns, task.id);
  if (!at) return board;
  const column = [...board.columns[at.status]];
  column[at.index] = toBoardTask(task);
  return { ...board, columns: { ...board.columns, [at.status]: column } };
}

import { vnDateOf } from "@/features/browse/dates";
import type { TaskStatus } from "./types";

// Nhãn hạn trên thẻ (BR-08, AC-01.2, Q-QA-08). Hàm THUẦN: nhận `now` (giờ máy chủ ước tính, ms).
//   - "Quá hạn": có hạn, dueAt < now, chưa Xong.
//   - "Sắp đến hạn": now ≤ dueAt ≤ now + 2 giờ (gồm hai biên), chưa Xong.
//   - Việc Xong: không nhãn hạn nào.

export const DUE_SOON_MS = 2 * 60 * 60_000;

export type DueState = "overdue" | "due-soon" | null;

export function dueState(dueAt: string | null, status: TaskStatus, now: number): DueState {
  if (dueAt === null || status === "DONE") return null;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return null;
  if (due < now) return "overdue";
  if (due <= now + DUE_SOON_MS) return "due-soon";
  return null;
}

// --- Tô màu theo hạn và đếm quá hạn (design wave5 3.1, 3.3) ------------------------------------

/**
 * Dấu hạn của thẻ: "overdue" (quá hạn, chưa Xong), "today" (còn hạn và hạn rơi vào hôm nay theo giờ
 * VN) hoặc null. Việc Xong không tô. Hạn hôm nay mà đã qua giờ thì là "overdue".
 */
export type DueFlag = "overdue" | "today" | null;

export function dueFlag(dueAt: string | null, status: TaskStatus, now: number): DueFlag {
  if (dueAt === null || status === "DONE") return null;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return null;
  if (due < now) return "overdue";
  return vnDateOf(new Date(due)) === vnDateOf(new Date(now)) ? "today" : null;
}

/** Số việc quá hạn trong danh sách (việc Xong không tính). */
export function countOverdue(
  tasks: ReadonlyArray<{ dueAt: string | null; status: TaskStatus }>,
  now: number,
): number {
  return tasks.filter((t) => dueState(t.dueAt, t.status, now) === "overdue").length;
}

/** Class viền trái 3px của thẻ theo dấu hạn; luôn đi kèm nhãn chữ ("Quá hạn" / "Hôm nay"). */
export function dueBorderClass(flag: DueFlag): string {
  if (flag === "overdue") return "border-l-[3px] border-l-destructive";
  if (flag === "today") return "border-l-[3px] border-l-flag";
  return "";
}

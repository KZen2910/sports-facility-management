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

import { addDays, vnDateOf, vnMinuteOfDay } from "@/features/browse/dates";
import { formatDateString, minutesToHhmm } from "@/lib/format";
import {
  DUE_MAX_DAYS,
  DUE_STEP_MINUTES,
  toUpdateBody,
  type TaskContent,
  type TaskFormValues,
  type UpdateTaskBody,
} from "@/lib/validation/tasks";
import type { TaskView } from "./types";

// Giá trị form của sheet tạo / sửa việc (design 4.1). Hàm THUẦN. Hạn nhập theo giờ Việt Nam: ngày
// (hôm nay .. hôm nay + 90 theo giờ máy chủ) + giờ bước 15 phút (BR-08).

export const DEFAULT_DUE_TIME = "17:00";

/** 96 mốc giờ trong ngày: "00:00", "00:15", … "23:45". */
export const TIME_OPTIONS: readonly string[] = Array.from(
  { length: (24 * 60) / DUE_STEP_MINUTES },
  (_, i) => minutesToHhmm(i * DUE_STEP_MINUTES),
);

/** Ngày + giờ theo giờ VN của một thời điểm ISO: "2026-11-24T10:00Z" → 2026-11-24, "17:00". */
export function vnDateTimeOf(iso: string): { date: string; time: string } {
  const instant = new Date(iso);
  return { date: vnDateOf(instant), time: minutesToHhmm(vnMinuteOfDay(instant)) };
}

/**
 * Ngày chọn được cho ô Hạn: hôm nay .. hôm nay + 90 (giờ VN theo `now`); hạn đang lưu nằm ngoài
 * khoảng (đã qua) vẫn được thêm để ô chọn có giá trị.
 */
export function dueDateOptions(now: number, current = ""): Array<{ value: string; label: string }> {
  const today = vnDateOf(new Date(now));
  const dates = Array.from({ length: DUE_MAX_DAYS + 1 }, (_, i) => addDays(today, i));
  if (current !== "" && !dates.includes(current)) {
    if (current < today) dates.unshift(current);
    else dates.push(current);
  }
  return dates.map((d) => ({ value: d, label: formatDateString(d) }));
}

export const EMPTY_FORM: TaskFormValues = {
  title: "",
  description: "",
  attach: "none",
  venueId: "",
  courtId: "",
  bookingId: "",
  dueDate: "",
  dueTime: DEFAULT_DUE_TIME,
  assigneeId: "",
};

/** Form ban đầu khi sửa một việc. */
export function formValuesOf(task: TaskView): TaskFormValues {
  const due = task.dueAt ? vnDateTimeOf(task.dueAt) : null;
  const a = task.attachment;
  return {
    title: task.title,
    description: task.description ?? "",
    attach: a === null ? "none" : a.type === "COURT" ? "court" : "booking",
    venueId: a?.type === "COURT" ? String(a.venue.id) : "",
    courtId: a?.type === "COURT" ? String(a.court.id) : "",
    bookingId: a?.type === "BOOKING" ? String(a.booking.id) : "",
    dueDate: due?.date ?? "",
    dueTime: due?.time ?? DEFAULT_DUE_TIME,
    assigneeId: task.assignee ? String(task.assignee.id) : "",
  };
}

/** Nội dung đang lưu của việc (để so khi sửa – chỉ gửi trường đã đổi, Q-QA-03). */
export function contentOf(task: TaskView): TaskContent {
  const a = task.attachment;
  return {
    title: task.title,
    description: task.description,
    courtId: a?.type === "COURT" ? a.court.id : null,
    bookingId: a?.type === "BOOKING" ? a.booking.id : null,
    dueAt: task.dueAt,
    assigneeId: task.assignee?.id ?? null,
  };
}

/**
 * Body PATCH khi lưu sheet sửa: `version` + trường đã đổi (Q-QA-03); null = không đổi gì. Mô tả bị ẩn
 * với tài khoản demo (`descriptionHidden`, M-3) → KHÔNG BAO GIỜ gửi `description` (gửi sẽ ghi đè mô
 * tả thật bằng chuỗi rỗng).
 */
export function updateBodyOf(task: TaskView, next: TaskContent): UpdateTaskBody | null {
  const initial = contentOf(task);
  const content = task.descriptionHidden ? { ...next, description: initial.description } : next;
  return toUpdateBody(initial, content, task.version);
}

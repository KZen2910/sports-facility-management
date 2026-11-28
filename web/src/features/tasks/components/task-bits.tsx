import type { ReactNode } from "react";
import { Ban, CircleAlert, Clock, MapPin, ReceiptText, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBookingCode, formatDayMonth, formatTimeRangeCompact } from "@/lib/format";
import type { DueState } from "../due";
import type { BoardTaskView, TaskAttachment } from "../types";

// Mảnh giao diện dùng chung của thẻ việc (ui-design: TaskLabel, Avatar) cho bảng Quản lý, DragOverlay
// và /staff/tasks. Chỉ render văn bản React (không HTML – design 5, XSS).

type LabelTone = "overdue" | "due-soon" | "neutral";

const TONE: Record<LabelTone, string> = {
  // Màu ghi thẳng theo Figma (đều đạt AA trên nền của nhãn)
  overdue:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  "due-soon":
    "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-100",
  neutral: "border-border bg-muted text-muted-foreground",
};

const TONE_ICON: Record<LabelTone, ReactNode> = {
  overdue: <CircleAlert className="size-3" aria-hidden="true" />,
  "due-soon": <Clock className="size-3" aria-hidden="true" />,
  neutral: <Ban className="size-3" aria-hidden="true" />,
};

/** Nhãn nhỏ: luôn có icon + chữ 12px. */
export function TaskLabel({ tone, children }: { tone: LabelTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border py-0.5 pr-2 pl-1.5 text-xs font-medium",
        TONE[tone],
      )}
    >
      {TONE_ICON[tone]}
      {children}
    </span>
  );
}

export const DUE_LABEL: Record<Exclude<DueState, null>, string> = {
  overdue: "Quá hạn",
  "due-soon": "Sắp đến hạn",
};

/** "Trần Văn Bình" → "TB" (chữ đầu của từ đầu và từ cuối). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : "";
  return `${first}${last}`.toLocaleUpperCase("vi");
}

/** Người làm: avatar chữ viết tắt + họ tên (+ "Ngừng hoạt động"); chưa giao: avatar nét đứt. */
export function AssigneeLine({ assignee }: { assignee: BoardTaskView["assignee"] }) {
  if (!assignee) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-ring bg-background"
          aria-hidden="true"
        >
          <UserRound className="size-3.5 text-muted-foreground" />
        </span>
        <span className="text-sm text-muted-foreground">Chưa giao</span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground"
        aria-hidden="true"
      >
        {initials(assignee.name)}
      </span>
      <span className="text-sm">{assignee.name}</span>
      {!assignee.isActive && <TaskLabel tone="neutral">Ngừng hoạt động</TaskLabel>}
    </div>
  );
}

/** Giờ + ngày của đơn gắn kèm: "18:00–19:30 25/11" (giờ VN). */
export const bookingSlotText = (startAt: string, endAt: string): string =>
  `${formatTimeRangeCompact(startAt, endAt)} ${formatDayMonth(startAt)}`;

/** "Sân 2 – Sao Mai" hoặc "Đơn #001024 · Sân 1 – Sao Mai · 18:00–19:30 25/11". */
export function attachmentText(attachment: TaskAttachment): string {
  const place = `${attachment.court.name} – ${attachment.venue.name}`;
  if (attachment.type === "COURT") return place;
  const { booking } = attachment;
  return `Đơn ${formatBookingCode(booking.id)} · ${place} · ${bookingSlotText(booking.startAt, booking.endAt)}`;
}

export function AttachmentLine({ attachment }: { attachment: TaskAttachment | null }) {
  if (!attachment) return null;
  const Icon = attachment.type === "COURT" ? MapPin : ReceiptText;
  const inactive = !attachment.court.isActive || !attachment.venue.isActive;
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Icon className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
        <span className="min-w-0 break-words">{attachmentText(attachment)}</span>
      </p>
      {attachment.type === "BOOKING" && attachment.booking.cancelled && (
        <TaskLabel tone="neutral">Đơn đã huỷ</TaskLabel>
      )}
      {inactive && <TaskLabel tone="neutral">Sân ngừng hoạt động</TaskLabel>}
    </div>
  );
}

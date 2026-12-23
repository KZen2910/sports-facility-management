"use client";

import {
  Bell,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Check,
  ClipboardList,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationDto, NotificationType } from "./types";

// Biểu tượng theo loại: lịch + (đơn mới), lịch × (huỷ), lịch đồng hồ (đổi lịch), bảng việc (việc).
const ICONS: Record<NotificationType, LucideIcon> = {
  BOOKING_CREATED: CalendarPlus,
  SERIES_CREATED: CalendarPlus,
  BOOKING_CANCELLED: CalendarX,
  SERIES_CANCELLED: CalendarX,
  BOOKING_CANCELLED_BY_ADMIN: CalendarX,
  SERIES_CANCELLED_BY_ADMIN: CalendarX,
  CUSTOMER_BOOKINGS_CANCELLED: CalendarX,
  BOOKING_RESCHEDULED: CalendarClock,
  TASK_ASSIGNED: ClipboardList,
  TASK_UPDATED: ClipboardList,
};

/**
 * Một dòng thông báo. Hai nút anh em trong `<li>` (không lồng nút trong nút): nút chính mở trang đích, nút
 * nhỏ chỉ đánh dấu đã đọc (chỉ có ở dòng chưa đọc). Tiêu đề / nội dung là văn bản thuần: React tự escape,
 * không dùng dangerouslySetInnerHTML (design 5, XSS).
 */
export function NotificationItem({
  notification,
  now,
  onOpen,
  onMarkRead,
}: {
  notification: NotificationDto;
  now: number;
  onOpen: (notification: NotificationDto) => void;
  onMarkRead: (notification: NotificationDto) => void;
}) {
  const unread = notification.readAt === null;
  const Icon = ICONS[notification.type] ?? Bell;
  return (
    <li
      data-unread={unread ? "true" : "false"}
      className={cn("flex items-stretch border-b last:border-b-0", unread && "bg-primary/5")}
    >
      <button
        type="button"
        onClick={() => onOpen(notification)}
        className="flex min-h-11 min-w-0 flex-1 gap-3 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            {unread && (
              <>
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                />
                <span className="sr-only">Chưa đọc: </span>
              </>
            )}
            <span
              className={cn("block text-sm break-words", unread ? "font-semibold" : "font-medium")}
            >
              {notification.title}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 block text-sm break-words text-muted-foreground">
            {notification.body}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {formatRelativeTime(notification.createdAt, now)}
          </span>
        </span>
      </button>
      {unread && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Đánh dấu đã đọc: ${notification.title}`}
          title="Đánh dấu đã đọc"
          onClick={() => onMarkRead(notification)}
          className="size-11 shrink-0 self-center rounded-full text-muted-foreground md:size-8"
        >
          <Check aria-hidden="true" />
        </Button>
      )}
    </li>
  );
}

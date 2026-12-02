import { memo } from "react";
import { formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  SUMMARY_LABEL,
  senderLabelForCustomer,
  senderLabelForStaff,
  summaryLines,
  systemText,
} from "../labels";
import type { PendingMessage } from "../messages-reducer";
import type { ChatMessage, ChatSide } from "../types";

// Một tin nhắn. MỌI chữ render dạng text (React tự escape; không HTML, không Markdown, không tự nhận
// link), xuống dòng giữ nguyên bằng whitespace-pre-wrap (BR-10, AC-03.6). Giờ theo lib/format.ts
// (giờ Việt Nam); tin khác ngày hôm nay thì thêm dd/MM/yyyy.

/** "18:30" cho tin hôm nay, "09/11/2026 18:30" cho tin ngày khác. */
export function messageTime(createdAt: string, now: Date = new Date()): string {
  const time = formatTime(createdAt);
  return formatDate(createdAt) === formatDate(now) ? time : `${formatDate(createdAt)} ${time}`;
}

type Props = {
  message: ChatMessage;
  side: ChatSide;
  /** Tên cụm: ghép "<tên> – Nhân viên <cụm>" cho khách (BR-08). */
  venueName: string;
  /** Hiện "Đã xem" dưới tin này. */
  seen?: boolean;
  now?: Date;
};

export const MessageBubble = memo(function MessageBubble({
  message,
  side,
  venueName,
  seen = false,
  now,
}: Props) {
  if (message.kind === "SYSTEM") {
    return (
      <li data-kind="system" className="px-4 py-1 text-center text-xs text-muted-foreground">
        {systemText(message.systemCode, side)}
      </li>
    );
  }

  if (message.kind === "SUMMARY") {
    return (
      <li data-kind="summary" className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl border border-dashed px-3.5 py-2 text-sm">
          <p className="mb-1 text-xs font-medium text-muted-foreground">{SUMMARY_LABEL}</p>
          <ul className="flex flex-col gap-0.5">
            {summaryLines(message.text).map((line, index) => (
              <li key={index} className="break-words whitespace-pre-wrap">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </li>
    );
  }

  const mine =
    side === "customer" ? message.sender?.role === "CUSTOMER" : message.sender?.role !== "CUSTOMER";
  const label =
    side === "customer"
      ? senderLabelForCustomer(message, venueName)
      : mine
        ? senderLabelForStaff(message)?.name
        : null;
  const admin = side === "staff" && message.sender?.role === "ADMIN";

  return (
    <li
      data-from={mine ? "mine" : "other"}
      className={cn("flex flex-col", mine ? "items-end" : "items-start")}
    >
      {label ? (
        <p className="mb-0.5 max-w-[85%] truncate text-xs text-muted-foreground">
          {label}
          {admin ? (
            <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 text-[0.7rem] font-medium text-secondary-foreground">
              Quản lý
            </span>
          ) : null}
        </p>
      ) : null}
      <p
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap",
          mine
            ? "rounded-tr-sm bg-primary text-primary-foreground"
            : "rounded-tl-sm bg-muted text-foreground",
        )}
      >
        {message.text}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        <time dateTime={message.createdAt}>{messageTime(message.createdAt, now)}</time>
        {seen ? <span className="ml-2">Đã xem</span> : null}
      </p>
    </li>
  );
});

type PendingProps = { pending: PendingMessage; onRetry: (clientMsgId: string) => void };

/** Tin của mình đang gửi hoặc gửi lỗi (nội dung giữ nguyên, "Thử lại" gửi cùng clientMsgId). */
export function PendingBubble({ pending, onRetry }: PendingProps) {
  return (
    <li data-from="mine" data-pending className="flex flex-col items-end">
      <p
        className={cn(
          "max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground",
          !pending.failed && "opacity-70",
        )}
      >
        {pending.text}
      </p>
      {pending.failed ? (
        <p
          role="alert"
          className="mt-0.5 flex items-center gap-2 text-xs text-red-800 dark:text-red-200"
        >
          Chưa gửi được
          <button
            type="button"
            onClick={() => onRetry(pending.clientMsgId)}
            className="focus-ring min-h-6 rounded px-1 font-medium underline underline-offset-2"
          >
            Thử lại
          </button>
        </p>
      ) : (
        <p className="mt-0.5 text-xs text-muted-foreground">Đang gửi…</p>
      )}
    </li>
  );
}

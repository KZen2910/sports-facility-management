"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronUp } from "lucide-react";
import { SectionError } from "@/components/feedback/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useStreamStatus } from "@/lib/realtime/event-stream";
import { cn } from "@/lib/utils";
import { RECONNECTING_TEXT } from "../labels";
import type { Conversation, ChatSide } from "../types";
import { useThread } from "../use-thread";
import { useTypingIndicator, useTypingSender } from "../use-typing";
import { Composer } from "./composer";
import { MessageBubble, PendingBubble } from "./message-bubble";

// Khung tin của MỘT cuộc, dùng chung cho widget (khách) và Hộp thư (nhân viên): danh sách tin, tải tin
// cũ khi cuộn lên, "đang gõ…", "đã xem", dòng "Đang kết nối lại…", ô nhập hoặc thông báo đã kết thúc.
// Đủ 4 trạng thái: skeleton (đang tải), lỗi + "Thử lại", có tin; (cuộc nào cũng có ít nhất một tin).

const NEAR_BOTTOM_PX = 120;
const LOAD_OLDER_AT_PX = 48;

type Props = {
  side: ChatSide;
  conversation: Conversation;
  /** Khung đang hiện (khung chat mở / trang Hộp thư đang xem): tin mới được đánh dấu đã đọc. */
  active: boolean;
  /** Chỗ cho nội dung thay ô nhập khi cuộc đã kết thúc (nút "Bắt đầu cuộc mới"). */
  closedFooter?: ReactNode;
  /** Câu thay cho thông báo mặc định khi cuộc đã kết thúc (xem lại cuộc cũ chỉ đọc). */
  closedText?: string;
  className?: string;
};

export function ThreadView({
  side,
  conversation,
  active,
  closedFooter,
  closedText,
  className,
}: Props) {
  const thread = useThread({ side, conversation, active });
  const typingName = useTypingIndicator(side, conversation.id);
  const sendTypingSignal = useTypingSender(side, conversation.id, conversation.status === "OPEN");
  const { offline } = useStreamStatus();
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const heightBeforeOlder = useRef<number | null>(null);
  const { state } = thread;
  const open = conversation.status === "OPEN";
  const venueName = conversation.venue.name;

  const lastId = state.messages.length > 0 ? state.messages[state.messages.length - 1].id : 0;
  const itemCount = state.messages.length + state.pending.length;

  // Giữ vị trí khi nạp tin cũ phía trên; còn lại bám đáy khi người dùng đang ở gần đáy hoặc vừa gửi
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (heightBeforeOlder.current !== null) {
      el.scrollTop = el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
      return;
    }
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [itemCount, lastId, thread.status, typingName]);

  const loadOlder = () => {
    const el = scrollRef.current;
    if (el) heightBeforeOlder.current = el.scrollHeight - el.scrollTop;
    void thread.loadOlder();
  };

  // Không nạp được: bỏ mốc giữ vị trí
  useEffect(() => {
    if (!thread.loadingOlder && thread.olderError) heightBeforeOlder.current = null;
  }, [thread.loadingOlder, thread.olderError]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (
      el.scrollTop < LOAD_OLDER_AT_PX &&
      state.hasMore &&
      !thread.loadingOlder &&
      !thread.olderError
    ) {
      loadOlder();
    }
  };

  if (thread.status === "loading") {
    return (
      <div
        role="status"
        aria-label="Đang tải tin nhắn"
        className={cn("flex flex-1 flex-col gap-3 p-3", className)}
      >
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="ml-auto h-10 w-1/2" />
        <Skeleton className="h-14 w-3/4" />
      </div>
    );
  }
  if (thread.status === "error") {
    return (
      <div className={cn("flex flex-1 flex-col justify-center p-3", className)}>
        <SectionError
          title="Không tải được tin nhắn"
          message="Vui lòng kiểm tra mạng và thử lại"
          onRetry={thread.retry}
        />
      </div>
    );
  }

  const seen = thread.seenId;
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {offline ? (
        <p role="status" className="bg-muted px-3 py-1.5 text-center text-xs text-muted-foreground">
          {RECONNECTING_TEXT}
        </p>
      ) : null}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
        data-testid="thread-scroll"
      >
        {state.hasMore ? (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              onClick={loadOlder}
              disabled={thread.loadingOlder}
              className="focus-ring inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium text-muted-foreground hover:bg-muted"
            >
              <ChevronUp className="size-3.5" aria-hidden="true" />
              {thread.loadingOlder
                ? "Đang tải…"
                : thread.olderError
                  ? "Thử lại tải tin cũ"
                  : "Xem tin cũ hơn"}
            </button>
          </div>
        ) : null}
        <ol aria-label="Tin nhắn" className="flex flex-col gap-3">
          {state.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              side={side}
              venueName={venueName}
              seen={message.id === seen}
            />
          ))}
          {state.pending.map((pending) => (
            <PendingBubble key={pending.clientMsgId} pending={pending} onRetry={thread.retrySend} />
          ))}
        </ol>
        <p role="status" className="mt-2 min-h-5 text-xs text-muted-foreground">
          {typingName ? `${typingName} đang gõ…` : null}
        </p>
      </div>
      {open ? (
        <Composer
          label={side === "customer" && !conversation.onDuty ? "Để lại lời nhắn" : "Nhập tin nhắn"}
          onSend={(text) => {
            stickToBottom.current = true;
            return thread.send(text);
          }}
          onTyping={sendTypingSignal}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 border-t p-3 text-center text-sm">
          <p className="text-muted-foreground">
            {closedText ??
              (side === "customer"
                ? "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới"
                : "Cuộc trò chuyện đã kết thúc")}
          </p>
          {closedFooter}
        </div>
      )}
    </div>
  );
}

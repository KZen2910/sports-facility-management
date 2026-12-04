"use client";

import type { AnswerContext } from "../answers/types";
import { describeBot } from "../answers/scripted-source";
import type { ConversationState } from "../conversation";
import type { MascotLive } from "../mascot/types";
import { MessageBubble } from "./message-bubble";

type Props = {
  state: ConversationState;
  ctx: AnswerContext;
  liveRef: { current: MascotLive };
  onTypingDone: () => void;
  onReveal: () => void;
  onNavigate?: () => void;
  /** Bấm nút "Gặp nhân viên" dưới câu trả lời có hành động handoff. */
  onHandoff?: () => void;
  onOpenTours?: () => void;
  /** Đường dẫn nút "Đăng nhập" (giữ trang đang xem qua `next`). */
  loginHref?: string;
};

/**
 * Danh sách tin: <ol aria-label="Tin nhắn"> KHÔNG có aria-live / role="log" (tin mới đọc qua
 * LiveAnnouncer một lần khi hiện đủ). Nội dung bot dựng lại từ script.ts theo loại + intentId.
 */
export function MessageList({
  state,
  ctx,
  liveRef,
  onTypingDone,
  onReveal,
  onNavigate,
  onHandoff,
  onOpenTours,
  loginHref,
}: Props) {
  return (
    <ol aria-label="Tin nhắn" className="flex flex-col gap-3">
      {state.messages.map((message) => (
        <MessageBubble
          key={message.id}
          message={message}
          reply={
            message.from === "bot" ? describeBot(message.kind, message.intentId, ctx) : undefined
          }
          typing={message.id === state.typingId}
          liveRef={liveRef}
          onTypingDone={onTypingDone}
          onReveal={onReveal}
          onNavigate={onNavigate}
          onHandoff={onHandoff}
          onOpenTours={onOpenTours}
          loginHref={loginHref}
        />
      ))}
      {state.phase === "thinking" ? (
        <li aria-hidden="true" className="flex" data-testid="thinking">
          <span className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-muted px-4 py-3">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-pulse"
                style={{ animationDelay: `${dot * 150}ms` }}
              />
            ))}
          </span>
        </li>
      ) : null}
    </ol>
  );
}

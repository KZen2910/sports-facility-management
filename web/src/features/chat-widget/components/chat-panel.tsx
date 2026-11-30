"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useMe } from "@/features/auth/hooks";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useResolvedTheme } from "@/components/theme/use-theme";
import { cn } from "@/lib/utils";
import { describeBot } from "../answers/scripted-source";
import { MORE_PROMPT } from "../answers/script";
import type { Audience } from "../answers/types";
import { DESKTOP_QUERY, MASCOT_NAME } from "../config";
import { historyOwner } from "../history";
import { useMascot } from "../mascot/use-mascot";
import { announcementOf, useChat } from "../use-chat";
import { useVisualViewport } from "../use-visual-viewport";
import type { PanelProps } from "./chat-widget";
import { ChatHeader } from "./chat-header";
import { ChatInput } from "./chat-input";
import { LiveAnnouncer } from "./live-announcer";
import { MessageList } from "./message-list";
import { PANEL_BASE_CLASS, PANEL_ID, panelBottomClass } from "./panel-layout";
import { PanelShell } from "./panel-shell";
import { QuickReplies } from "./quick-replies";

// Khung chat (TẦNG 1): Dialog của Radix (focus, Esc, aria-modal, khoá cuộn có sẵn). Dưới 640px là hộp
// thoại modal toàn màn hình (giữ focus trong khung, trang sau không cuộn); từ 640px là khung nổi
// KHÔNG modal (trang phía sau vẫn cuộn và dùng được, bấm ra ngoài không đóng). Đổi qua lại ngưỡng khi
// đang mở thì dựng lại Dialog ở chế độ mới, hội thoại giữ nguyên (state nằm ở ChatSession).

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type Session = {
  audience: Audience;
  userName: string | null;
  /** key của ChatSession theo owner nên lịch sử khác chủ bị bỏ khi đổi tài khoản. */
  owner: ReturnType<typeof historyOwner>;
};

export default function ChatPanel({ onClose, navRem }: PanelProps) {
  const me = useMe();
  // Chờ biết đang đăng nhập hay không để khỏi hiện menu khách rồi nhảy sang menu nhân viên
  if (me.isPending) {
    return <PanelShell variant="loading" navRem={navRem} onClose={onClose} />;
  }
  const user = me.data ?? null;
  const session: Session = {
    audience: user?.role ?? "guest",
    userName: user?.name ?? null,
    owner: historyOwner(user?.id),
  };
  return <ChatSession key={session.owner} session={session} onClose={onClose} navRem={navRem} />;
}

function ChatSession({
  session,
  onClose,
  navRem,
}: PanelProps & {
  session: Session;
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const theme = useResolvedTheme();
  const mascot = useMascot();
  const chat = useChat({
    audience: session.audience,
    userName: session.userName,
    owner: session.owner,
    reducedMotion,
    onMascot: mascot.send,
  });
  const { state, ctx } = chat;

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  useVisualViewport(content, !isDesktop);

  // Tin mới: cuộn xuống cuối
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages.length, state.phase]);

  const target = announcementOf(state);
  let announcement: { key: string; text: string } | null = null;
  if (target) {
    const message = state.messages.find((m) => m.id === target.id);
    if (message && message.from === "bot") {
      const reply = describeBot(message.kind, message.intentId, ctx);
      const labels = reply.links.map((link) => link.label).join(", ");
      announcement = {
        key: target.key,
        text: labels ? `${reply.text} Có liên kết: ${labels}.` : reply.text,
      };
    }
  }

  const lastMessage = state.messages[state.messages.length - 1];
  const showMore =
    lastMessage?.from === "bot" && (lastMessage.kind === "answer" || lastMessage.kind === "soon");

  return (
    <DialogPrimitive.Root
      // Đổi chế độ modal / không modal: dựng lại Dialog (hội thoại ở ChatSession nên còn nguyên)
      key={isDesktop ? "floating" : "fullscreen"}
      open
      modal={!isDesktop}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        {/* Khoá cuộn trang phía sau chỉ ở chế độ modal (< 640px): Radix đặt RemoveScroll (data-scroll-locked
            trên body) bên trong Overlay, nên thiếu Overlay thì lăn chuột trên header vẫn cuộn trang (BUG-CW-01).
            Khung nổi >= 640px không có Overlay và không khoá (AC-01.2). */}
        {!isDesktop ? <DialogPrimitive.Overlay className="fixed inset-0 z-50" /> : null}
        <DialogPrimitive.Content
          ref={setContent}
          id={PANEL_ID}
          aria-describedby={undefined}
          className={cn(PANEL_BASE_CLASS, panelBottomClass(navRem))}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          // Focus trả về nút nổi do ChatWidget lo
          onCloseAutoFocus={(event) => event.preventDefault()}
          // Khung nổi không đóng khi bấm / focus ra ngoài (trang phía sau vẫn dùng được, AC-01.2)
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">
            Trò chuyện với {MASCOT_NAME}
          </DialogPrimitive.Title>
          <ChatHeader
            mascotState={mascot.state}
            liveRef={mascot.liveRef}
            reducedMotion={reducedMotion}
            theme={theme}
            onReset={chat.reset}
            onClose={() => onClose()}
          />
          <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain p-3">
            <MessageList
              state={state}
              ctx={ctx}
              liveRef={mascot.liveRef}
              onTypingDone={chat.finishTyping}
              onReveal={chat.finishTyping}
              onNavigate={isDesktop ? undefined : () => onClose({ restoreFocus: false })}
            />
            {state.phase === "ready" ? (
              <QuickReplies
                menu={chat.menu}
                prompt={showMore ? MORE_PROMPT : undefined}
                onChoose={chat.chooseIntent}
              />
            ) : null}
          </div>
          <ChatInput ref={inputRef} onSend={chat.sendText} />
          <LiveAnnouncer announcement={announcement} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

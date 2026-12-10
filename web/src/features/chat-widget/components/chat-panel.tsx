"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BookOpen, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { authLink } from "@/features/auth/components/auth-link";
import { useMe } from "@/features/auth/hooks";
import { getChatState } from "@/features/live-chat/unread-store";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useResolvedTheme } from "@/components/theme/use-theme";
import { cn } from "@/lib/utils";
import { describeMessage } from "../answers/describe";
import { MORE_PROMPT } from "../answers/script";
import type { Audience } from "../answers/types";
import type { ChatMessage } from "../conversation";
import { DESKTOP_QUERY, MASCOT_NAME } from "../config";
import { historyOwner } from "../history";
import { useMascot } from "../mascot/use-mascot";
import { useAiAssistant } from "../use-ai-assistant";
import { announcementOf, useChat } from "../use-chat";
import { useVisualViewport } from "../use-visual-viewport";
import type { PanelProps } from "./chat-widget";
import { ChatHeader } from "./chat-header";
import { ChatInput } from "./chat-input";
import { LiveAnnouncer } from "./live-announcer";
import { MessageList } from "./message-list";
import { ICON_BUTTON_CLASS, PANEL_BASE_CLASS, PANEL_ID, panelBottomClass } from "./panel-layout";
import { PanelShell } from "./panel-shell";
import { QuickReplies } from "./quick-replies";
import { StaffChat } from "./staff-chat-loader";
import { ToursMode } from "./tours-mode";

// Khung chat (TẦNG 1): Dialog của Radix (focus, Esc, aria-modal, khoá cuộn có sẵn). Dưới 640px là hộp
// thoại modal toàn màn hình (giữ focus trong khung, trang sau không cuộn); từ 640px là khung nổi
// KHÔNG modal (trang phía sau vẫn cuộn và dùng được, bấm ra ngoài không đóng). Đổi qua lại ngưỡng khi
// đang mở thì dựng lại Dialog ở chế độ mới, hội thoại giữ nguyên (state nằm ở ChatSession).

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** "/venues/nha-thi-dau-binh-minh" → slug của cụm đang xem (gợi ý cụm khi chat, BR-04). */
const VENUE_PATH = /^\/venues\/([^/]+)\/?$/;
export const venueSlugOf = (pathname: string | null): string | null => {
  const slug = pathname ? VENUE_PATH.exec(pathname)?.[1] : null;
  return slug ? decodeURIComponent(slug) : null;
};

/** Tối đa 5 câu người dùng đã hỏi Rái Cá, mới nhất cuối, mỗi câu ≤ 200 ký tự (BR-03, Q11). */
export const summaryOf = (messages: readonly ChatMessage[]): string[] =>
  messages
    .flatMap((m) => (m.from === "user" ? [m.text.trim().slice(0, 200)] : []))
    .filter((text) => text !== "")
    .slice(-5);

type Session = {
  audience: Audience;
  userName: string | null;
  /** key của ChatSession theo owner nên lịch sử khác chủ bị bỏ khi đổi tài khoản. */
  owner: ReturnType<typeof historyOwner>;
};

/** Khung chờ khi chunk chế độ nhân viên (tầng 1b) đang tải. */
function StaffChatFallback({ onClose }: { onClose: () => void }) {
  return (
    <div role="status" aria-label="Đang tải" className="flex flex-1 flex-col">
      <div className="flex justify-end bg-secondary px-2 py-2">
        <button
          type="button"
          aria-label="Đóng trò chuyện"
          onClick={onClose}
          className={ICON_BUTTON_CLASS}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col gap-3 p-3">
        <div className="h-6 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-16 w-full animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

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
  const assistant = useAiAssistant(session.audience);
  const chat = useChat({
    source: assistant.source,
    audience: session.audience,
    userName: session.userName,
    owner: session.owner,
    reducedMotion,
    onMascot: mascot.send,
  });
  const { state, ctx } = chat;
  const pathname = usePathname();
  // "bot" = Rái Cá trả lời soạn sẵn; "staff" = chat với nhân viên (khách đã đăng nhập); "tours" = danh
  // sách hướng dẫn sử dụng (guided-tours). Khách đang có tin chưa đọc thì mở thẳng cuộc trò chuyện
  // (huy hiệu trên nút nổi, AC-03.4).
  const [mode, setMode] = useState<"bot" | "staff" | "tours">(() =>
    session.audience === "CUSTOMER" && getChatState().customerUnread > 0 ? "staff" : "bot",
  );
  const loginHref = authLink(
    "/login",
    typeof window === "undefined"
      ? pathname
      : `${window.location.pathname}${window.location.search}`,
  );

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
      const reply = describeMessage(message, ctx);
      const labels = reply.links.map((link) => link.label).join(", ");
      const card = reply.ai?.card ? " Có thẻ xác nhận bên dưới." : "";
      announcement = {
        key: target.key,
        text: `${reply.text}${card}${labels ? ` Có liên kết: ${labels}.` : ""}`,
      };
    }
  }

  const lastMessage = state.messages[state.messages.length - 1];
  const showMore =
    lastMessage?.from === "bot" &&
    (lastMessage.kind === "answer" || lastMessage.kind === "soon" || lastMessage.kind === "ai");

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
          {mode === "tours" ? (
            <ToursMode
              onBack={() => setMode("bot")}
              onClose={() => onClose()}
              loginHref={loginHref}
            />
          ) : mode === "staff" ? (
            <Suspense fallback={<StaffChatFallback onClose={() => onClose()} />}>
              <StaffChat
                venueSlug={venueSlugOf(pathname)}
                summary={summaryOf(state.messages)}
                onBack={() => setMode("bot")}
                onClose={() => onClose()}
                loginHref={loginHref}
              />
            </Suspense>
          ) : (
            <>
              <ChatHeader
                mascotState={mascot.state}
                liveRef={mascot.liveRef}
                reducedMotion={reducedMotion}
                theme={theme}
                onReset={chat.reset}
                onClose={() => onClose()}
                actions={
                  <button
                    type="button"
                    aria-label="Hướng dẫn sử dụng"
                    onClick={() => setMode("tours")}
                    className={ICON_BUTTON_CLASS}
                  >
                    <BookOpen className="size-5" aria-hidden="true" />
                  </button>
                }
              />
              <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain p-3">
                <MessageList
                  state={state}
                  ctx={ctx}
                  liveRef={mascot.liveRef}
                  onTypingDone={chat.finishTyping}
                  onReveal={chat.finishTyping}
                  onNavigate={isDesktop ? undefined : () => onClose({ restoreFocus: false })}
                  onHandoff={() => setMode("staff")}
                  onOpenTours={() => setMode("tours")}
                  loginHref={loginHref}
                  onCardChange={chat.updateCard}
                />
                {state.phase === "ready" ? (
                  <QuickReplies
                    menu={chat.menu}
                    prompt={showMore ? MORE_PROMPT : undefined}
                    onChoose={chat.chooseIntent}
                  />
                ) : null}
              </div>
              <ChatInput ref={inputRef} onSend={chat.sendText} ai={assistant.input} />
              <LiveAnnouncer announcement={announcement} />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, History, X } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { eventStream } from "@/lib/realtime/event-stream";
import { chatKeys, closeConversation, fetchStart, useCustomerDetail } from "../api";
import { chatErrorMessage, errorCodeOf, isSessionError } from "../errors";
import { DEMO_NOTICE_TEXT, dutyLine } from "../labels";
import type { ChatMessage, Conversation } from "../types";
import { setChatViewing, setCustomerUnread, setOpenConversationId } from "../unread-store";
import { ChatHistory } from "./chat-history";
import { StartStep } from "./start-step";
import { ThreadView } from "./thread-view";

// Chế độ "nhân viên" của widget (TẦNG 1b, tải lười khi khách bấm "Gặp nhân viên", design live-chat 4.1).
// Ba màn trong khung: chính (bước bắt đầu hoặc cuộc đang mở), "Cuộc trò chuyện trước", xem lại một cuộc
// cũ (chỉ đọc). Chỉ khách đã đăng nhập tới được đây (chat-panel quyết định theo vai trò).

type View = { name: "main" } | { name: "history" } | { name: "past"; id: number };

type Props = {
  /** Slug cụm của trang đang xem (`/venues/[slug]`), để gợi ý cụm (BR-04). */
  venueSlug: string | null;
  /** Câu người dùng đã hỏi Rái Cá (tối đa 5, mới nhất cuối) để gửi kèm (BR-03). */
  summary: readonly string[];
  onBack: () => void;
  onClose: () => void;
  /** Link "Đăng nhập" khi phiên hết (giữ trang đang xem qua `next`). */
  loginHref: string;
};

export default function StaffChat({ venueSlug, summary, onBack, onClose, loginHref }: Props) {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ name: "main" });
  const [activeId, setActiveId] = useState<number | null | undefined>(undefined);
  const [expired, setExpired] = useState(false);
  const startKey = chatKeys.start(venueSlug);
  const start = useQuery({
    queryKey: startKey,
    queryFn: ({ signal }) => fetchStart(venueSlug, signal),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  // Đang xem cuộc: tin mới đọc ngay, huy hiệu nút nổi không nhảy
  useEffect(() => {
    setChatViewing(true);
    return () => setChatViewing(false);
  }, []);

  useEffect(
    () =>
      eventStream.subscribe((event) => {
        if (event.type === "session-expired") setExpired(true);
      }, "customer"),
    [],
  );

  // Cho watcher (tầng 0) biết có cuộc đang mở để nó giữ luồng SSE khi khung đóng
  const openId = start.data?.current?.id ?? null;
  useEffect(() => {
    if (start.data) setOpenConversationId(openId);
  }, [start.data, openId]);

  const currentId = activeId !== undefined ? activeId : openId;

  const startNew = () => {
    setActiveId(null);
    void queryClient.invalidateQueries({ queryKey: startKey });
  };

  const onCreated = (conversation: Conversation, messages: ChatMessage[]) => {
    queryClient.setQueryData(chatKeys.detail("customer", conversation.id), conversation);
    queryClient.setQueryData(chatKeys.latest("customer", conversation.id), {
      data: messages,
      meta: { hasMore: false, nextBefore: null },
    });
    setOpenConversationId(conversation.id);
    setCustomerUnread(0);
    setActiveId(conversation.id);
  };

  const title =
    view.name === "history"
      ? "Cuộc trò chuyện trước"
      : view.name === "past"
        ? "Cuộc trò chuyện đã kết thúc"
        : "Chat với nhân viên";

  const goBack = () => {
    if (view.name === "past") setView({ name: "history" });
    else if (view.name === "history") setView({ name: "main" });
    else onBack();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="staff-chat">
      <div className="flex items-center gap-1 bg-secondary px-2 py-2">
        <button
          type="button"
          onClick={goBack}
          aria-label={view.name === "main" ? "Về Rái Cá" : "Quay lại"}
          className="focus-ring inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-secondary-foreground hover:bg-background/60"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
          {view.name === "main" ? "Về Rái Cá" : null}
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-base font-semibold text-secondary-foreground">
          {title}
        </p>
        {view.name === "main" ? (
          <button
            type="button"
            onClick={() => setView({ name: "history" })}
            aria-label="Cuộc trò chuyện trước"
            className="focus-ring inline-flex size-10 items-center justify-center rounded-full text-secondary-foreground hover:bg-background/60"
          >
            <History className="size-5" aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng trò chuyện"
          className="focus-ring inline-flex size-10 items-center justify-center rounded-full text-secondary-foreground hover:bg-background/60"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      {expired ? (
        <p
          role="alert"
          className="flex items-center justify-between gap-2 bg-muted px-3 py-2 text-sm"
        >
          Phiên đăng nhập đã hết, vui lòng đăng nhập lại
          <a href={loginHref} className="focus-ring shrink-0 font-medium text-primary underline">
            Đăng nhập
          </a>
        </p>
      ) : null}

      {view.name === "history" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ChatHistory onOpen={(id) => setView({ name: "past", id })} />
        </div>
      ) : view.name === "past" ? (
        <PastConversation id={view.id} />
      ) : start.isPending ? (
        <div role="status" aria-label="Đang tải" className="flex flex-col gap-3 p-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : start.isError ? (
        <div className="p-3">
          <SectionError
            title="Không mở được trò chuyện"
            message={chatErrorMessage(start.error)}
            onRetry={() => void start.refetch()}
          />
        </div>
      ) : currentId !== null ? (
        <ConversationPane key={currentId} id={currentId} onNew={startNew} />
      ) : (
        <StartStep
          data={start.data}
          summary={summary}
          onCreated={onCreated}
          onOpenExisting={(id) => {
            setActiveId(id);
            void queryClient.invalidateQueries({ queryKey: startKey });
          }}
          onStale={() => void queryClient.invalidateQueries({ queryKey: startKey })}
        />
      )}
    </div>
  );
}

function PastConversation({ id }: { id: number }) {
  const detail = useCustomerDetail(id);
  if (detail.isPending) {
    return (
      <div role="status" aria-label="Đang tải" className="flex flex-col gap-3 p-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-10 w-1/2" />
      </div>
    );
  }
  if (detail.isError) {
    return errorPane(detail.error, () => void detail.refetch());
  }
  return (
    <ThreadView
      side="customer"
      conversation={detail.data}
      active={false}
      closedText="Cuộc trò chuyện đã kết thúc"
    />
  );
}

function errorPane(error: unknown, retry: () => void, action?: ReactNode) {
  if (errorCodeOf(error) === "CHAT_NOT_FOUND") {
    return <EmptyState title="Không tìm thấy cuộc trò chuyện" action={action} />;
  }
  return (
    <div className="p-3">
      <SectionError
        title="Không tải được cuộc trò chuyện"
        message={chatErrorMessage(error)}
        retry={!isSessionError(error)}
        onRetry={retry}
      />
    </div>
  );
}

function ConversationPane({ id, onNew }: { id: number; onNew: () => void }) {
  const queryClient = useQueryClient();
  const detail = useCustomerDetail(id);
  const [confirming, setConfirming] = useState(false);
  const detailKey = chatKeys.detail("customer", id);

  const close = useMutation({
    mutationFn: () => closeConversation("customer", id),
    onSuccess: (conversation) => {
      queryClient.setQueryData(detailKey, conversation);
      void queryClient.invalidateQueries({ queryKey: chatKeys.latest("customer", id) });
      setOpenConversationId(null);
      setCustomerUnread(0);
      setConfirming(false);
    },
    onError: (error) => {
      // Cuộc đã kết thúc từ nơi khác (tab khác, nhân viên): coi như xong, tải lại chi tiết
      if (errorCodeOf(error) === "CHAT_CLOSED") {
        void queryClient.invalidateQueries({ queryKey: detailKey });
        setConfirming(false);
      }
    },
  });

  if (detail.isPending) {
    return (
      <div role="status" aria-label="Đang tải" className="flex flex-col gap-3 p-3">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-10 w-3/4" />
      </div>
    );
  }
  if (detail.isError) {
    return errorPane(
      detail.error,
      () => void detail.refetch(),
      <Button onClick={onNew}>Bắt đầu cuộc mới</Button>,
    );
  }
  const conversation = detail.data;
  const open = conversation.status === "OPEN";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-2 border-b px-3 py-2">
        <div className="min-w-0 text-xs text-muted-foreground">
          {open ? <p>{dutyLine(conversation.venue, conversation.onDuty)}</p> : null}
          {conversation.demoNotice ? <p className="mt-0.5">{DEMO_NOTICE_TEXT}</p> : null}
        </div>
        {open ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="focus-ring min-h-9 shrink-0 rounded-md px-2 text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Kết thúc trò chuyện
          </button>
        ) : null}
      </div>
      <ThreadView
        side="customer"
        conversation={conversation}
        active
        closedFooter={<Button onClick={onNew}>Bắt đầu cuộc mới</Button>}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Kết thúc trò chuyện?"
        description="Sau khi kết thúc, bạn không gửi thêm tin vào cuộc này được. Bạn vẫn xem lại được trong 30 ngày."
        confirmLabel="Kết thúc"
        cancelLabel="Tiếp tục chat"
        pending={close.isPending}
        onConfirm={() => close.mutate()}
      >
        {close.isError && errorCodeOf(close.error) !== "CHAT_CLOSED" ? (
          <p role="alert" className="text-sm text-red-800 dark:text-red-200">
            {chatErrorMessage(close.error)}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

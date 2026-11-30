"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Phone } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { displayPhone, phoneHref } from "@/lib/format";
import { chatKeys, closeConversation, useStaffDetail } from "../api";
import { chatErrorMessage, errorCodeOf } from "../errors";
import { ThreadView } from "./thread-view";

// Một cuộc trò chuyện ở Hộp thư (design live-chat 4.2, AC-05.2..05.6): thẻ khách (họ tên, SĐT bấm gọi,
// liên kết lịch sân hôm nay), tin (tải thêm khi cuộn lên), gửi tin, "đang gõ…", "đã xem", kết thúc.
// 404 CHAT_NOT_FOUND (ngoài phạm vi / không tồn tại / mã sai) → trang rỗng, không lộ nội dung.

const NOT_FOUND_TITLE = "Không tìm thấy cuộc trò chuyện";

function BackToInbox() {
  return (
    <Link
      href="/staff/inbox"
      className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Về Hộp thư
    </Link>
  );
}

export function InboxThread({ id }: { id: number | null }) {
  if (id === null) {
    return <EmptyState title={NOT_FOUND_TITLE} action={<BackToInbox />} />;
  }
  return <Loaded key={id} id={id} />;
}

function Loaded({ id }: { id: number }) {
  const queryClient = useQueryClient();
  const detail = useStaffDetail(id);
  const [confirming, setConfirming] = useState(false);
  const detailKey = chatKeys.detail("staff", id);

  const close = useMutation({
    mutationFn: () => closeConversation("staff", id),
    onSuccess: (conversation) => {
      queryClient.setQueryData(detailKey, (old: object | undefined) => ({
        ...old,
        ...conversation,
      }));
      void queryClient.invalidateQueries({ queryKey: chatKeys.latest("staff", id) });
      void queryClient.invalidateQueries({ queryKey: chatKeys.inboxAll() });
      void queryClient.invalidateQueries({ queryKey: chatKeys.inboxUnread() });
      setConfirming(false);
    },
    onError: (error) => {
      if (errorCodeOf(error) === "CHAT_CLOSED") {
        void queryClient.invalidateQueries({ queryKey: detailKey });
        setConfirming(false);
      }
    },
  });

  if (detail.isPending) {
    return (
      <div
        role="status"
        aria-label="Đang tải cuộc trò chuyện"
        className="flex flex-1 flex-col gap-3 p-4"
      >
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="ml-auto h-10 w-1/2" />
      </div>
    );
  }
  if (detail.isError) {
    if (errorCodeOf(detail.error) === "CHAT_NOT_FOUND") {
      return <EmptyState title={NOT_FOUND_TITLE} action={<BackToInbox />} />;
    }
    return (
      <div className="flex-1 p-4">
        <SectionError
          title="Không tải được cuộc trò chuyện"
          message={chatErrorMessage(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      </div>
    );
  }

  const conversation = detail.data;
  const { customer, venue } = conversation;
  const open = conversation.status === "OPEN";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b p-3">
        <div className="lg:hidden">
          <BackToInbox />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{customer.name}</h2>
            <p className="text-xs text-muted-foreground">
              {venue.name}
              {open ? "" : " · Đã kết thúc"}
            </p>
            {customer.phone ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm">
                <Phone className="size-4 shrink-0" aria-hidden="true" />
                {customer.contactMasked ? (
                  <span>{displayPhone(customer.phone, true)}</span>
                ) : (
                  <a
                    href={phoneHref(displayPhone(customer.phone, false))}
                    className="focus-ring rounded font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {displayPhone(customer.phone, false)}
                  </a>
                )}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              href={`/staff?venue=${encodeURIComponent(venue.slug)}`}
              className="focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium hover:bg-muted"
            >
              <CalendarDays className="size-4" aria-hidden="true" />
              Lịch sân hôm nay
            </Link>
            {open ? (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="focus-ring min-h-9 rounded-full border px-3 text-xs font-medium hover:bg-muted"
              >
                Kết thúc trò chuyện
              </button>
            ) : null}
          </div>
        </div>
      </div>
      <ThreadView side="staff" conversation={conversation} active />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Kết thúc trò chuyện?"
        description="Khách sẽ thấy cuộc trò chuyện đã kết thúc và không gửi thêm tin vào cuộc này được."
        confirmLabel="Kết thúc"
        cancelLabel="Tiếp tục"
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

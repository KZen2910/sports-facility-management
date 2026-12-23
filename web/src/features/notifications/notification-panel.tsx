"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BellOff, CheckCheck, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchNotifications } from "./api";
import { NOTIFICATION_LOAD_ERROR } from "./messages";
import { NotificationItem } from "./notification-item";
import { notificationKeys } from "./query-keys";
import { isSafeHref } from "./safe-href";
import type { NotificationDto } from "./types";
import { newestIdIn, useMarkAllRead, useMarkRead } from "./use-mark-read";

const SKELETON_ROWS = 4;
const CLOCK_TICK_MS = 60_000;

/** Giờ hiện tại cập nhật mỗi phút để "5 phút trước" không đứng yên khi panel mở lâu. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Nội dung danh sách thông báo, dùng chung cho Popover (≥ 768px) và Sheet (< 768px). Chỉ được mount khi
 * panel đang mở nên không gọi API khi đóng. Mở panel KHÔNG tự đánh dấu đã đọc (AC-03.3).
 */
export function NotificationPanel({
  unreadCount,
  onNavigate,
}: {
  /** Số chưa đọc đang hiện ở huy hiệu: nút "Đánh dấu đã đọc tất cả" bị vô hiệu khi 0. */
  unreadCount: number | undefined;
  /** Gọi trước khi điều hướng để đóng panel. */
  onNavigate: () => void;
}) {
  const router = useRouter();
  const now = useNow();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const query = useInfiniteQuery({
    queryKey: notificationKeys.list(),
    queryFn: ({ pageParam, signal }) => fetchNotifications({ cursor: pageParam }, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 0,
    retry: false,
  });

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const hasUnreadInList = items.some((item) => item.readAt === null);
  const canMarkAll = (unreadCount ?? 0) > 0 || hasUnreadInList;

  const open = (notification: NotificationDto) => {
    if (notification.readAt === null) markRead.mutate(notification.id);
    onNavigate();
    if (isSafeHref(notification.href)) router.push(notification.href);
  };

  const showError = query.isError && items.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b py-2 pr-14 pl-4 md:pr-3">
        <h2 className="text-base font-semibold">Thông báo</h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!canMarkAll || markAll.isPending}
          onClick={() => markAll.mutate(newestIdIn(query.data))}
          className="h-9 shrink-0 text-primary md:h-7"
        >
          <CheckCheck aria-hidden="true" />
          Đánh dấu đã đọc tất cả
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:max-h-[420px]">
        {query.isPending && (
          <div role="status" className="divide-y">
            <span className="sr-only">Đang tải thông báo</span>
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <div key={index} className="flex gap-3 px-4 py-3" aria-hidden="true">
                <Skeleton className="size-8 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              </div>
            ))}
          </div>
        )}

        {showError && (
          <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <TriangleAlert className="size-8 text-destructive" aria-hidden="true" />
            <p className="font-medium">{NOTIFICATION_LOAD_ERROR}</p>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={() => void query.refetch()}
            >
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        )}

        {query.isSuccess && items.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <BellOff className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">Bạn chưa có thông báo nào</p>
            <p className="max-w-[16rem] text-sm text-muted-foreground">
              Đơn đặt sân và công việc mới sẽ hiện ở đây.
            </p>
          </div>
        )}

        {items.length > 0 && (
          <>
            <ul aria-label="Danh sách thông báo">
              {items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  now={now}
                  onOpen={open}
                  onMarkRead={(n) => markRead.mutate(n.id)}
                />
              ))}
            </ul>
            {query.isFetchNextPageError && (
              <div role="alert" className="flex flex-col items-center gap-2 px-4 py-4 text-center">
                <p className="text-sm font-medium">{NOTIFICATION_LOAD_ERROR}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 md:h-9"
                  onClick={() => void query.fetchNextPage()}
                >
                  <RotateCcw aria-hidden="true" />
                  Thử lại
                </Button>
              </div>
            )}
            {query.hasNextPage && !query.isFetchNextPageError && (
              <div className="p-3 text-center">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full md:h-9"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  {query.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

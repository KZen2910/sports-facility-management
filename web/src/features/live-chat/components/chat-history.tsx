"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { chatKeys, fetchHistory } from "../api";
import { chatErrorMessage } from "../errors";
import { closeReasonText, systemText } from "../labels";
import type { HistoryItem } from "../types";

// "Cuộc trò chuyện trước" (AC-04.3, BR-15): cuộc đã kết thúc trong 30 ngày, chỉ đọc. Đủ 4 trạng thái.

function previewOf(item: HistoryItem): string {
  const last = item.lastMessage;
  if (!last) return closeReasonText(item.closeReason, "customer");
  if (last.kind === "SYSTEM") return systemText(last.systemCode, "customer");
  return last.text;
}

export function ChatHistory({ onOpen }: { onOpen: (id: number) => void }) {
  const query = useInfiniteQuery({
    queryKey: chatKeys.history(),
    queryFn: ({ pageParam, signal }) => fetchHistory(pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    staleTime: 0,
  });

  if (query.isPending) {
    return (
      <div role="status" aria-label="Đang tải" className="flex flex-col gap-2 p-3">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="p-3">
        <SectionError
          title="Không tải được các cuộc trò chuyện trước"
          message={chatErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }
  const items = query.data.pages.flatMap((page) => page.data);
  if (items.length === 0) {
    return (
      <EmptyState
        title="Chưa có cuộc trò chuyện nào trước đây"
        description="Các cuộc đã kết thúc trong 30 ngày gần nhất sẽ hiện ở đây."
      />
    );
  }
  return (
    <div className="flex flex-col gap-2 p-3">
      <ul aria-label="Cuộc trò chuyện trước" className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item.id)}
              className="focus-ring flex min-h-14 w-full flex-col gap-0.5 rounded-xl border px-3 py-2 text-left hover:bg-muted"
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium">{item.venue.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatDate(item.closedAt ?? item.createdAt)}
                </span>
              </span>
              <span className="truncate text-sm text-muted-foreground">{previewOf(item)}</span>
            </button>
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <button
          type="button"
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
          className="focus-ring min-h-10 self-center rounded-full border px-4 text-sm font-medium hover:bg-muted"
        >
          {query.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
        </button>
      ) : null}
    </div>
  );
}

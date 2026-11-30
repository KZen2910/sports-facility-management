"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useStaffVenues } from "@/features/staff-schedule/api";
import { cn } from "@/lib/utils";
import { chatKeys, fetchInbox } from "../api";
import { chatErrorMessage } from "../errors";
import { systemText } from "../labels";
import type { InboxItem } from "../types";
import { badgeText } from "../unread-store";
import { messageTime } from "./message-bubble";

// Danh sách cuộc trò chuyện của Hộp thư (design live-chat 4.2, AC-05.1, AC-06.2): sắp theo tin mới nhất,
// lọc "Đang mở / Đã kết thúc" và theo cụm, 20 cuộc / trang. Đủ 4 trạng thái.

type Status = "OPEN" | "CLOSED";

function previewOf(item: InboxItem): string {
  const last = item.lastMessage;
  if (!last) return "";
  if (last.kind === "SYSTEM") return systemText(last.systemCode, "staff");
  if (last.kind === "SUMMARY") return `Đã hỏi Rái Cá: ${last.text.split("\n").join(" · ")}`;
  return last.text;
}

export function InboxRow({ item, selected }: { item: InboxItem; selected: boolean }) {
  const preview = previewOf(item);
  return (
    <li>
      <Link
        href={`/staff/inbox/${item.id}`}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "focus-ring flex min-h-16 flex-col gap-0.5 border-b px-3 py-2.5 hover:bg-muted",
          selected && "bg-muted",
        )}
      >
        <span className="flex items-baseline justify-between gap-2">
          <span
            className={cn("truncate text-sm", item.unread > 0 ? "font-semibold" : "font-medium")}
          >
            {item.customer.name}
          </span>
          <time dateTime={item.lastMessageAt} className="shrink-0 text-xs text-muted-foreground">
            {messageTime(item.lastMessageAt)}
          </time>
        </span>
        <span className="truncate text-xs text-muted-foreground">{item.venue.name}</span>
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-sm text-muted-foreground">{preview}</span>
          {item.unread > 0 ? (
            <span
              aria-label={`${item.unread} tin chưa đọc`}
              className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground"
            >
              {badgeText(item.unread)}
            </span>
          ) : null}
        </span>
        {item.openedOffDuty ? (
          <span className="mt-0.5 self-start rounded bg-secondary px-1.5 py-0.5 text-[0.7rem] font-medium text-secondary-foreground">
            Lời nhắn ngoài giờ
          </span>
        ) : null}
      </Link>
    </li>
  );
}

export function InboxList({ selectedId }: { selectedId: number | null }) {
  const [status, setStatus] = useState<Status>("OPEN");
  const [venueId, setVenueId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const venues = useStaffVenues();
  const query = useQuery({
    queryKey: chatKeys.inbox(status, venueId, page),
    queryFn: ({ signal }) => fetchInbox({ status, venueId, page }, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const meta = query.data?.meta;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b p-3">
        <div
          role="group"
          aria-label="Trạng thái cuộc trò chuyện"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          {(
            [
              ["OPEN", "Đang mở"],
              ["CLOSED", "Đã kết thúc"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
              className={cn(
                "focus-ring min-h-9 rounded-md text-sm font-medium",
                status === value ? "bg-background shadow-sm" : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor="inbox-venue" className="sr-only">
            Cụm sân
          </label>
          <select
            id="inbox-venue"
            value={venueId ?? ""}
            onChange={(event) => {
              setVenueId(event.target.value ? Number(event.target.value) : null);
              setPage(1);
            }}
            className="focus-ring h-10 w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm"
          >
            <option value="">Tất cả cụm sân</option>
            {(venues.data?.data ?? []).map((venue) => (
              <option key={venue.id} value={venue.id}>
                {venue.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.isPending ? (
          <div role="status" aria-label="Đang tải danh sách" className="flex flex-col gap-2 p-3">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-16 w-full" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="p-3">
            <SectionError
              title="Không tải được danh sách"
              message={chatErrorMessage(query.error)}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={
              status === "OPEN"
                ? "Chưa có tin nhắn nào từ khách"
                : "Chưa có cuộc trò chuyện nào đã kết thúc"
            }
            description={
              status === "OPEN"
                ? "Khi khách nhắn cho cụm sân bạn phụ trách, cuộc trò chuyện sẽ hiện ở đây."
                : undefined
            }
          />
        ) : (
          <ul aria-label="Cuộc trò chuyện">
            {query.data.data.map((item) => (
              <InboxRow key={item.id} item={item} selected={item.id === selectedId} />
            ))}
          </ul>
        )}
      </div>

      {meta && meta.totalPages > 1 ? (
        <nav
          aria-label="Phân trang"
          className="flex items-center justify-between gap-2 border-t p-2 text-sm"
        >
          <button
            type="button"
            disabled={meta.page <= 1}
            onClick={() => setPage(meta.page - 1)}
            aria-label="Trang trước"
            className="focus-ring inline-flex size-10 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <span className="text-muted-foreground">
            Trang {meta.page} / {meta.totalPages}
          </span>
          <button
            type="button"
            disabled={meta.page >= meta.totalPages}
            onClick={() => setPage(meta.page + 1)}
            aria-label="Trang sau"
            className="focus-ring inline-flex size-10 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}

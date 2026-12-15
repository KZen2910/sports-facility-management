"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Info, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMonthKey } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import type { CostNotice } from "../types";
import { expensesHref } from "@/features/admin-expenses/search-params";

// Cảnh báo chưa nhập chi phí (design 4.2, AC-04.5, BR-13). `warning`: biểu tượng + chữ đỏ + link
// "Nhập chi phí"; `info` (tháng hiện tại): nhãn trung tính. Không bao giờ chỉ dựa vào màu. Nhiều cụm × nhiều
// tháng có thể tới hàng chục dòng: chỉ hiện NOTICE_PREVIEW dòng đầu, phần còn lại sau nút "Xem thêm n cảnh báo".

export const NOTICE_PREVIEW = 3;

export const noticeText = (notice: CostNotice): string =>
  notice.level === "warning"
    ? `Chưa nhập chi phí: ${notice.venueName} tháng ${formatMonthKey(notice.month)} – lợi nhuận có thể cao hơn thực tế`
    : `Tháng ${formatMonthKey(notice.month)} chưa nhập chi phí (${notice.venueName})`;

export function CostNotices({ notices }: { notices: readonly CostNotice[] }) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  if (notices.length === 0) return null;
  const hidden = Math.max(0, notices.length - NOTICE_PREVIEW);
  const shown = expanded ? notices : notices.slice(0, NOTICE_PREVIEW);
  return (
    <div className="flex flex-col items-start gap-2">
      <ul id={listId} aria-label="Cảnh báo chi phí" className="flex w-full flex-col gap-2">
        {shown.map((notice) => {
          const warning = notice.level === "warning";
          return (
            <li
              key={`${notice.venueId}-${notice.month}`}
              data-level={notice.level}
              className={
                warning
                  ? "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-200"
                  : "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
              }
            >
              {warning ? (
                <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Info className="size-4 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">{noticeText(notice)}</span>
              <Link
                href={expensesHref({ month: notice.month, venueId: notice.venueId })}
                className="inline-flex min-h-11 items-center font-medium underline underline-offset-2 focus-ring lg:min-h-8"
              >
                Nhập chi phí
              </Link>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          {expanded ? "Thu gọn cảnh báo" : `Xem thêm ${hidden} cảnh báo`}
        </Button>
      )}
    </div>
  );
}

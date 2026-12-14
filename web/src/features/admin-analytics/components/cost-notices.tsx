import Link from "next/link";
import { Info, TriangleAlert } from "lucide-react";
import { formatMonthKey } from "@/lib/format";
import type { CostNotice } from "../types";
import { expensesHref } from "../search-params";

// Cảnh báo chưa nhập chi phí (design 4.2, AC-04.5, BR-13). `warning`: biểu tượng + chữ đỏ + link
// "Nhập chi phí"; `info` (tháng hiện tại): nhãn trung tính. Không bao giờ chỉ dựa vào màu.

export const noticeText = (notice: CostNotice): string =>
  notice.level === "warning"
    ? `Chưa nhập chi phí: ${notice.venueName} tháng ${formatMonthKey(notice.month)} – lợi nhuận có thể cao hơn thực tế`
    : `Tháng ${formatMonthKey(notice.month)} chưa nhập chi phí (${notice.venueName})`;

export function CostNotices({ notices }: { notices: readonly CostNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <ul aria-label="Cảnh báo chi phí" className="flex flex-col gap-2">
      {notices.map((notice) => {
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
              href={expensesHref(notice.month, notice.venueId)}
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-2 focus-ring lg:min-h-8"
            >
              Nhập chi phí
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

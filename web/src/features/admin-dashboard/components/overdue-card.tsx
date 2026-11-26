import Link from "next/link";
import { ArrowRight, Check, CircleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInteger } from "@/lib/format";
import { BLOCK_ERROR_TITLES } from "../errors";
import { OVERDUE_TASKS_HREF } from "../search-params";
import { BlockError } from "./block-states";

// Thẻ "Việc quá hạn" (AC-05.1, BR-12): số việc quá hạn toàn hệ thống (không theo cụm). Có việc → nền
// đỏ nhạt + icon + chữ (không chỉ dựa vào màu), cả thẻ là link tới Kanban lọc sẵn việc quá hạn.
// Không có → câu trung tính.

type Props = {
  count: number | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
};

const CARD = "flex min-h-18 items-center gap-3 rounded-xl border p-4";

export function OverdueCard({ count, loading, error, onRetry }: Props) {
  let body;
  if (loading) {
    body = <Skeleton className="h-18 rounded-xl" data-testid="overdue-skeleton" />;
  } else if (error || count === undefined) {
    body = (
      <div className="rounded-xl border bg-background p-4">
        <BlockError title={BLOCK_ERROR_TITLES.overdue} onRetry={onRetry} />
      </div>
    );
  } else if (count === 0) {
    body = (
      <div className={`${CARD} bg-background text-sm text-muted-foreground`}>
        <Check className="size-4 shrink-0" aria-hidden="true" />
        <p>Không có việc quá hạn</p>
      </div>
    );
  } else {
    body = (
      <Link
        href={OVERDUE_TASKS_HREF}
        className={`${CARD} border-red-200 bg-red-50 text-red-700 hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-red-900 dark:bg-red-950 dark:text-red-300`}
      >
        <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex flex-1 flex-col">
          <span className="text-sm font-medium">Việc quá hạn</span>
          <span className="text-2xl leading-8 font-bold tabular-nums">{formatInteger(count)}</span>
        </span>
        <span className="flex items-center gap-1 text-sm font-medium">
          Xem việc
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </Link>
    );
  }
  return <section aria-label="Việc quá hạn">{body}</section>;
}

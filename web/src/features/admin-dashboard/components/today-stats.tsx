import { Skeleton } from "@/components/ui/skeleton";
import { formatInteger, formatWeekdayDate } from "@/lib/format";
import { BLOCK_ERROR_TITLES } from "../errors";
import type { DashboardToday } from "../types";
import { BlockError, DashboardCard } from "./block-states";

// Khối "Hôm nay": 4 ô số (AC-02.1). Rỗng = 4 số 0. Lỗi API today dùng chung câu với khối Sắp diễn ra.

const TILES = [
  ["playing", "Đơn chơi hôm nay"],
  ["checkedIn", "Đã nhận sân"],
  ["created", "Mới đặt hôm nay"],
  ["cancelled", "Đã huỷ hôm nay"],
] as const;

type Props = {
  today: DashboardToday | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
};

export function TodayStats({ today, loading, error, onRetry }: Props) {
  let body;
  if (loading) {
    body = (
      <div className="grid grid-cols-2 gap-2" data-testid="today-skeleton">
        {TILES.map(([key]) => (
          <Skeleton key={key} className="h-17 rounded-lg" />
        ))}
      </div>
    );
  } else if (error || !today) {
    body = <BlockError title={BLOCK_ERROR_TITLES.today} onRetry={onRetry} />;
  } else {
    body = (
      <dl className="grid grid-cols-2 gap-2">
        {TILES.map(([key, label]) => (
          <div key={key} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            <dt className="text-sm text-neutral-600 dark:text-neutral-300">{label}</dt>
            <dd className="text-2xl leading-8 font-bold tabular-nums">
              {formatInteger(today.counts[key])}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <DashboardCard
      id="today"
      title="Hôm nay"
      subtitle={
        today && !loading && !error ? (
          <p className="text-sm text-muted-foreground">{formatWeekdayDate(today.date, ", ")}</p>
        ) : undefined
      }
    >
      {body}
    </DashboardCard>
  );
}

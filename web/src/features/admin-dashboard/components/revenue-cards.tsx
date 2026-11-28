import { Skeleton } from "@/components/ui/skeleton";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BLOCK_ERROR_TITLES } from "../errors";
import {
  PERIOD_TITLES,
  compareText,
  orderCountText,
  periodCaption,
  type CompareTone,
} from "../format";
import type { RevenuePeriod } from "../types";
import { useCountUp } from "../use-count-up";
import { BlockError } from "./block-states";
import { Sparkline } from "./sparkline";

// 3 thẻ doanh thu Hôm nay / Tuần này / Tháng này (design 4.1, AC-01.1..AC-01.5). Rỗng là dữ liệu
// bình thường (0 ₫, 0 đơn, "Không đổi"); lỗi: một khối lỗi thay cả hàng 3 thẻ (ui-design 4.5).
// Màu tăng / giảm luôn đi kèm mũi tên chữ "▲" / "▼" (không chỉ dựa vào màu). Wave2: chú thích "Tạm
// tính…" chỉ một dòng chung dưới hàng thẻ; mỗi thẻ có sparkline theo ngày (nếu API có `series`) và
// số tiền đếm lên khi có dữ liệu.

const TONE_CLASS: Readonly<Record<CompareTone, string>> = {
  up: "text-green-700 dark:text-green-400",
  down: "text-red-700 dark:text-red-400",
  neutral: "text-muted-foreground",
};

export const REVENUE_NOTE = "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra";
const ROW = "grid gap-4 lg:grid-cols-3";

type Props = {
  periods: RevenuePeriod[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
};

export function RevenueCards({ periods, loading, error, onRetry }: Props) {
  let body;
  if (loading) {
    body = (
      <div data-testid="revenue-skeleton">
        <div className={ROW}>
          {[0, 1, 2].map((i) => (
            <RevenueSkeleton key={i} />
          ))}
        </div>
        <Skeleton className="mt-3 h-4 w-72 max-w-full" />
      </div>
    );
  } else if (error || !periods) {
    body = (
      <div className="rounded-xl border bg-background p-4 lg:p-5">
        <BlockError title={BLOCK_ERROR_TITLES.revenue} onRetry={onRetry} />
      </div>
    );
  } else {
    body = (
      <>
        <ul className={ROW}>
          {periods.map((period) => (
            <li key={period.key}>
              <RevenueCard period={period} today={todayOf(periods)} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{REVENUE_NOTE}</p>
      </>
    );
  }
  return (
    <section aria-labelledby="revenue-title">
      <h2 id="revenue-title" className="sr-only">
        Doanh thu
      </h2>
      {body}
    </section>
  );
}

/** Ngày VN "hôm nay" theo API (kỳ today có from = to = hôm nay); thiếu kỳ thì dùng cuối kỳ cuối. */
function todayOf(periods: readonly RevenuePeriod[]): string {
  return periods.find((p) => p.key === "today")?.to ?? periods[0]?.to ?? "";
}

/** Số tiền lớn: đếm lên từ 0 (hoặc từ số cũ) tối đa 600 ms; xong là đúng chuỗi API, qua formatVnd. */
function AnimatedAmount({ amount }: { amount: string }) {
  const target = Number(amount);
  const safe = Number.isSafeInteger(target);
  const shown = useCountUp(safe ? target : 0);
  const settled = !safe || shown === target;
  return <>{formatVnd(settled ? amount : Math.round(shown))}</>;
}

function RevenueCard({ period, today }: { period: RevenuePeriod; today: string }) {
  const compare = compareText(period);
  return (
    <article className="flex h-full flex-col gap-1 rounded-xl border bg-background p-4 lg:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base leading-6 font-semibold">{PERIOD_TITLES[period.key]}</h3>
        <p className="text-xs font-medium text-muted-foreground tabular-nums">
          {periodCaption(period.key, period.from, period.to)}
        </p>
      </div>
      <p className="type-figure lg:text-[2rem] lg:leading-10 xl:text-[2.75rem] xl:leading-12">
        <AnimatedAmount amount={period.amount} />
      </p>
      <p className="text-sm text-muted-foreground">{orderCountText(period.count)}</p>
      <p className={cn("text-sm font-medium", TONE_CLASS[compare.tone])}>{compare.text}</p>
      <Sparkline series={period.series} today={today} />
    </article>
  );
}

function RevenueSkeleton() {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-background p-4 lg:p-5">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-11 w-50 max-w-full lg:h-12" />
      <Skeleton className="h-4 w-15" />
      <Skeleton className="h-4 w-45 max-w-full" />
      <Skeleton className="mt-2 h-10 w-full" />
    </div>
  );
}

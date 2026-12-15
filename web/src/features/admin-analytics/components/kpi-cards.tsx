import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BlockError } from "@/components/charts/block-states";
import { formatInteger, formatSignedPercent, formatSoldHours, formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BLOCK_ERROR_TITLES, BUSY_MESSAGE } from "../errors";
import {
  metricCompare,
  moneyDiffCompare,
  optionalVnd,
  orderCountText,
  pointsCompare,
  profitText,
  type CompareResult,
} from "../format";
import type { AnalyticsOccupancy, AnalyticsSummary } from "../types";

// 9 thẻ chỉ số (design 4.2, AC-01.3, AC-01.4, AC-01.6, AC-04.3, AC-04.4, BR-03, BR-07, BR-10, BR-12).
// Màu tăng / giảm luôn đi kèm mũi tên chữ; số âm có dấu "−" và chữ "Lỗ". Lọc môn (summary.cost = null):
// ẩn Chi phí, Lợi nhuận, Biên và thay bằng ghi chú BR-12. Thẻ "Tỷ lệ lấp đầy" lấy từ A4 nên có lỗi riêng
// và vẫn hiện khi A1 (chỉ số) lỗi (AC-02.8: lỗi một khối không làm mất khối khác).

export const REVENUE_NOTE = "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra";
export const FUTURE_NOTE = "Gồm ngày chưa tới";
export const CANCEL_NOTE = "Theo ngày chơi";
export const COST_NOTE = "Phân bổ theo ngày từ chi phí tháng";
export const OCCUPANCY_NOTE = "Theo giờ mở cửa và sân hiện tại";
export const NO_PREVIOUS_TEXT = "Không có kỳ trước";
export const SPORT_FILTER_NOTE = "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn";

const TONE_CLASS = {
  good: "text-green-700 dark:text-green-400",
  bad: "text-red-700 dark:text-red-400",
  neutral: "text-muted-foreground",
} as const;

type Props = {
  summary: AnalyticsSummary | undefined;
  summaryLoading: boolean;
  summaryError: boolean;
  onRetrySummary: () => void;
  occupancy: AnalyticsOccupancy | undefined;
  occupancyLoading: boolean;
  occupancyError: boolean;
  onRetryOccupancy: () => void;
  /** API đang bận (429 / 503 sau khi đã thử lại): câu "Hệ thống đang bận" thay mô tả lỗi mạng. */
  summaryBusy?: boolean;
  occupancyBusy?: boolean;
  compare: boolean;
  /** Chỉ số (A1) đang tải lại, còn dữ liệu cũ. */
  stale?: boolean;
  /** Tỷ lệ lấp đầy (A4) đang tải lại, còn dữ liệu cũ: chỉ thẻ đó mờ / aria-busy. */
  occupancyStale?: boolean;
};

export function KpiCards({
  summary,
  summaryLoading,
  summaryError,
  onRetrySummary,
  occupancy,
  occupancyLoading,
  occupancyError,
  onRetryOccupancy,
  summaryBusy,
  occupancyBusy,
  compare,
  stale,
  occupancyStale,
}: Props) {
  let body: ReactNode;
  if (summaryLoading) {
    body = (
      <ul className={GRID} data-testid="kpi-skeleton">
        {Array.from({ length: 9 }, (_, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl border bg-background p-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-32 max-w-full" />
            <Skeleton className="h-4 w-28 max-w-full" />
          </li>
        ))}
      </ul>
    );
  } else if (summaryError || !summary) {
    // A1 lỗi: báo lỗi chỉ số nhưng thẻ "Tỷ lệ lấp đầy" (A4, truy vấn riêng) vẫn hiện
    body = (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl border bg-background p-4 lg:p-5">
          <BlockError
            title={BLOCK_ERROR_TITLES.summary}
            description={summaryBusy ? BUSY_MESSAGE : undefined}
            onRetry={onRetrySummary}
          />
        </div>
        <ul className={GRID}>
          <OccupancyCard
            occupancy={occupancy}
            loading={occupancyLoading}
            error={occupancyError}
            busy={occupancyBusy}
            stale={occupancyStale}
            onRetry={onRetryOccupancy}
            compare={compare}
            hasPrevious={occupancy ? occupancy.previousRate !== null : false}
          />
        </ul>
      </div>
    );
  } else {
    body = (
      <SummaryGrid
        stale={stale}
        summary={summary}
        compare={compare}
        occupancy={occupancy}
        occupancyLoading={occupancyLoading}
        occupancyError={occupancyError}
        occupancyBusy={occupancyBusy}
        occupancyStale={occupancyStale}
        onRetryOccupancy={onRetryOccupancy}
      />
    );
  }
  return (
    <section aria-labelledby="kpi-title">
      <h2 id="kpi-title" className="sr-only">
        Chỉ số tổng quan
      </h2>
      {body}
    </section>
  );
}

const GRID = "grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4 xl:grid-cols-5";

function Card({
  title,
  value,
  sub,
  compare,
  notes,
  valueClass,
  stale,
  children,
}: {
  title: string;
  value: string;
  sub?: string;
  compare?: CompareResult | null;
  notes?: readonly string[];
  valueClass?: string;
  stale?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="min-w-0">
      <article
        aria-busy={stale || undefined}
        className={cn(
          "flex h-full flex-col gap-1 rounded-xl border bg-background p-3 transition-opacity lg:p-4",
          stale && "opacity-60",
        )}
      >
        <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
        <p
          className={cn(
            "text-xl leading-7 font-semibold tabular-nums break-words lg:text-2xl",
            valueClass,
          )}
        >
          {value}
        </p>
        {sub && <p className="text-sm text-muted-foreground tabular-nums">{sub}</p>}
        {compare && (
          <p className={cn("text-sm font-medium", TONE_CLASS[compare.tone])}>{compare.text}</p>
        )}
        {children}
        {notes?.map((note) => (
          <p key={note} className="text-xs text-muted-foreground">
            {note}
          </p>
        ))}
      </article>
    </li>
  );
}

function SummaryGrid({
  stale,
  summary,
  compare,
  occupancy,
  occupancyLoading,
  occupancyError,
  occupancyBusy,
  occupancyStale,
  onRetryOccupancy,
}: {
  /** A1 đang tải lại, còn dữ liệu cũ: các thẻ lấy từ A1 mờ + aria-busy (thẻ lấp đầy theo A4, tự mờ riêng). */
  stale?: boolean;
  summary: AnalyticsSummary;
  compare: boolean;
  occupancy: AnalyticsOccupancy | undefined;
  occupancyLoading: boolean;
  occupancyError: boolean;
  occupancyBusy?: boolean;
  occupancyStale?: boolean;
  onRetryOccupancy: () => void;
}) {
  const hasPrevious = summary.previous !== null;
  // Khi bật so sánh mà không có kỳ trước: một dòng chữ; tắt công tắc: không có dòng so sánh
  const wrap = (result: CompareResult | null): CompareResult | null => {
    if (!compare) return null;
    if (!hasPrevious) return { text: NO_PREVIOUS_TEXT, tone: "neutral" };
    return result;
  };
  const { revenue, bookings, soldMinutes, averageOrder, cancellation, cost, profit, margin } =
    summary;
  const loss = profit !== null && /^-\d*[1-9]/.test(profit.value);

  return (
    <>
      <ul className={GRID}>
        <Card
          stale={stale}
          title="Doanh thu"
          value={formatVnd(revenue.value ?? "0")}
          compare={wrap(metricCompare(revenue, "doanh thu"))}
          notes={summary.includesFuture ? [REVENUE_NOTE, FUTURE_NOTE] : [REVENUE_NOTE]}
        />
        <Card
          stale={stale}
          title="Số đơn"
          value={formatInteger(bookings.value ?? 0)}
          sub={orderCountText(bookings.value ?? 0)}
          compare={wrap(metricCompare(bookings, "đơn"))}
        />
        <Card
          stale={stale}
          title="Giờ đã bán"
          value={formatSoldHours(soldMinutes.value ?? 0)}
          compare={wrap(metricCompare(soldMinutes, "giờ đã bán"))}
        />
        <Card
          stale={stale}
          title="Giá trị trung bình / đơn"
          value={optionalVnd(averageOrder.value)}
          compare={wrap(averageOrder.value === null ? null : metricCompare(averageOrder, "đơn"))}
        />
        <OccupancyCard
          occupancy={occupancy}
          loading={occupancyLoading}
          error={occupancyError}
          busy={occupancyBusy}
          stale={occupancyStale}
          onRetry={onRetryOccupancy}
          compare={compare}
          hasPrevious={hasPrevious}
        />
        <Card
          stale={stale}
          title="Tỷ lệ huỷ"
          value={cancellation.rate === null ? "—" : formatSignedPercent(cancellation.rate)}
          sub={
            cancellation.rate === null
              ? undefined
              : `(${formatInteger(cancellation.cancelled)} / ${formatInteger(cancellation.base)} đơn)`
          }
          compare={wrap(pointsCompare(cancellation.diffPoints, true))}
          notes={[
            `Khách huỷ ${formatInteger(cancellation.byCustomer)} · Quản lý huỷ hộ ${formatInteger(cancellation.byAdmin)}`,
            CANCEL_NOTE,
          ]}
        />
        {cost && profit && margin && (
          <>
            <Card
              stale={stale}
              title="Chi phí"
              value={formatVnd(cost.value ?? "0")}
              compare={wrap(metricCompare(cost, "chi phí", true))}
              notes={[COST_NOTE]}
            />
            <Card
              stale={stale}
              title="Lợi nhuận"
              value={profitText(profit.value)}
              valueClass={loss ? "text-red-700 dark:text-red-400" : undefined}
              compare={wrap(moneyDiffCompare(profit.diff))}
            />
            <Card
              stale={stale}
              title="Biên lợi nhuận"
              value={margin.rate === null ? "—" : formatSignedPercent(margin.rate)}
              valueClass={
                margin.rate !== null && margin.rate < 0
                  ? "text-red-700 dark:text-red-400"
                  : undefined
              }
              compare={wrap(pointsCompare(margin.diffPoints))}
            />
          </>
        )}
      </ul>
      {(!cost || !profit || !margin) && (
        <p className="mt-3 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {SPORT_FILTER_NOTE}
        </p>
      )}
    </>
  );
}

function OccupancyCard({
  occupancy,
  loading,
  error,
  busy,
  stale,
  onRetry,
  compare,
  hasPrevious,
}: {
  occupancy: AnalyticsOccupancy | undefined;
  loading: boolean;
  error: boolean;
  busy?: boolean;
  /** Đang tải lại (A4), còn dữ liệu cũ: thẻ mờ + aria-busy. */
  stale?: boolean;
  onRetry: () => void;
  compare: boolean;
  hasPrevious: boolean;
}) {
  if (loading) {
    return (
      <li
        className="flex flex-col gap-2 rounded-xl border bg-background p-3 lg:p-4"
        data-testid="occupancy-card-skeleton"
      >
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-20" />
      </li>
    );
  }
  if (error || !occupancy) {
    return (
      <li className="col-span-2 min-w-0 rounded-xl border bg-background p-3 lg:col-span-1 lg:p-4">
        <BlockError
          title={BLOCK_ERROR_TITLES.occupancyCard}
          description={busy ? BUSY_MESSAGE : undefined}
          onRetry={onRetry}
        />
      </li>
    );
  }
  const compareLine = !compare
    ? null
    : !hasPrevious
      ? { text: NO_PREVIOUS_TEXT, tone: "neutral" as const }
      : pointsCompare(occupancy.diffPoints);
  return (
    <Card
      title="Tỷ lệ lấp đầy"
      value={
        !occupancy.hasActiveCourts || occupancy.rate === null
          ? "—"
          : formatSignedPercent(occupancy.rate)
      }
      compare={compareLine}
      notes={[OCCUPANCY_NOTE]}
      stale={stale}
    />
  );
}

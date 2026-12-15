"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BarList, type BarListItem } from "@/components/charts/bar-list";
import { ChartFrame, type LegendItem } from "@/components/charts/chart-frame";
import { Heatmap, type HeatDay } from "@/components/charts/heatmap";
import { StackedBars, type StackPoint } from "@/components/charts/stacked-bars";
import { TimeSeriesChart, type TimePoint } from "@/components/charts/time-series-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { expenseCategoryLabel } from "@/lib/expense-category";
import {
  formatInteger,
  formatSignedVnd,
  formatSoldHours,
  formatVnd,
  formatWeekday,
} from "@/lib/format";
import { BLOCK_ERROR_TITLES, BUSY_MESSAGE } from "../errors";
import {
  LOSS_WORD,
  pointAxisLabel,
  pointLabel,
  pointSummary,
  profitText,
  sharePercent,
} from "../format";
import { EXPENSES_BASE } from "@/features/admin-expenses/search-params";
import type {
  AnalyticsBreakdown,
  AnalyticsCustomers,
  AnalyticsGroup,
  AnalyticsOccupancy,
  AnalyticsSummary,
  AnalyticsTimeseries,
} from "../types";

// Các khối biểu đồ của trang Thống kê (design 4.2, FE-7). Mỗi khối nhận dữ liệu + trạng thái của CHÍNH
// query của nó, nên lỗi một khối không làm hỏng khối khác (AC-02.8); đều có "Xem dạng bảng".

type BlockState = {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  stale?: boolean;
  /** API đang bận (429 / 503 sau khi đã thử lại): hiện câu "Hệ thống đang bận" thay mô tả lỗi mạng. */
  busy?: boolean;
};

const errorDescriptionOf = (b: BlockState): string | undefined =>
  b.busy ? BUSY_MESSAGE : undefined;

const chartSkeleton = <Skeleton className="h-60 w-full" />;
const listSkeleton = (
  <div className="flex flex-col gap-4">
    {[0, 1, 2, 3].map((i) => (
      <Skeleton key={i} className="h-9 w-full" />
    ))}
  </div>
);

const stateOf = (b: BlockState, hasData: boolean): "loading" | "error" | "ready" =>
  b.loading ? "loading" : b.error || !hasData ? "error" : "ready";

// ---- Theo thời gian ----------------------------------------------------------------------------

export const NO_ORDERS_TEXT = "Chưa có đơn nào trong kỳ này";

export function TimeseriesBlock({
  data,
  block,
  compare,
}: {
  data: AnalyticsTimeseries | undefined;
  block: BlockState;
  compare: boolean;
}) {
  const hasCost = data?.totals.cost != null;
  const showPrevious = compare && data?.previous != null;
  const group: AnalyticsGroup = data?.group ?? "day";
  const points: TimePoint[] = (data?.points ?? []).map((p) => ({
    key: p.key,
    axisLabel: pointAxisLabel(p, group),
    summary: pointSummary(p, group, showPrevious),
    revenue: Number(p.revenue),
    cost: p.cost === null ? null : Number(p.cost),
    profit: p.profit === null ? null : Number(p.profit),
    previousRevenue: p.previousRevenue === null ? null : Number(p.previousRevenue),
  }));
  const legend: LegendItem[] = [{ label: "Doanh thu", color: "chart-1", swatch: "bar" }];
  if (hasCost) legend.push({ label: "Chi phí", color: "chart-4", swatch: "bar" });
  if (hasCost) legend.push({ label: "Lợi nhuận", color: "foreground", swatch: "line" });
  if (showPrevious) legend.push({ label: "Doanh thu kỳ trước", color: "chart-2", swatch: "dash" });

  const head = ["Kỳ", "Số đơn", "Giờ đã bán", "Doanh thu"];
  if (hasCost) head.push("Chi phí", "Lợi nhuận");
  if (showPrevious) head.push("Doanh thu kỳ trước");
  const rows: ReactNode[][] = (data?.points ?? []).map((p) => {
    const row: ReactNode[] = [
      pointLabel(p, group),
      formatInteger(p.count),
      formatSoldHours(p.minutes),
      formatSignedVnd(p.revenue),
    ];
    if (hasCost)
      row.push(
        p.cost === null ? "—" : formatSignedVnd(p.cost),
        p.profit === null ? "—" : profitText(p.profit),
      );
    if (showPrevious)
      row.push(p.previousRevenue === null ? "—" : formatSignedVnd(p.previousRevenue));
    return row;
  });
  if (data) {
    const t = data.totals;
    const total: ReactNode[] = [
      "Tổng",
      formatInteger(t.count),
      formatSoldHours(t.minutes),
      formatSignedVnd(t.revenue),
    ];
    if (hasCost)
      total.push(
        t.cost === null ? "—" : formatSignedVnd(t.cost),
        t.profit === null ? "—" : profitText(t.profit),
      );
    if (showPrevious) total.push("—");
    rows.push(total);
  }

  return (
    <ChartFrame
      id="timeseries"
      title="Doanh thu, chi phí, lợi nhuận theo thời gian"
      subtitle={
        hasCost ? (
          <p className="text-xs text-muted-foreground">Phân bổ theo ngày từ chi phí tháng</p>
        ) : undefined
      }
      state={stateOf(block, data !== undefined)}
      errorTitle={BLOCK_ERROR_TITLES.timeseries}
      errorDescription={errorDescriptionOf(block)}
      onRetry={block.onRetry}
      emptyMessage={NO_ORDERS_TEXT}
      skeleton={chartSkeleton}
      legend={legend}
      busy={block.stale}
      table={{
        caption: "Doanh thu, chi phí và lợi nhuận theo từng điểm, kèm dòng Tổng",
        head,
        rows,
      }}
      note={
        data && data.totals.count === 0 ? (
          <span className="text-sm text-foreground">{NO_ORDERS_TEXT}</span>
        ) : hasCost ? (
          <span>Lợi nhuận âm hiện kèm dấu − và chữ &quot;{LOSS_WORD}&quot;.</span>
        ) : undefined
      }
    >
      <TimeSeriesChart points={points} showPrevious={showPrevious} />
    </ChartFrame>
  );
}

// ---- Theo cụm / môn / sân ----------------------------------------------------------------------

export const NO_REVENUE_TEXT = "Chưa có doanh thu trong kỳ này";

function rowsToItems<T extends { id: number; name: string; amount: string; percent: number }>(
  rows: readonly T[],
  hint?: (row: T) => string | undefined,
): BarListItem[] {
  return rows.map((row) => ({
    key: String(row.id),
    label: row.name,
    hint: hint?.(row),
    valueText: formatVnd(row.amount),
    percentText: `${row.percent}%`,
    percent: row.percent,
  }));
}

function breakdownTable(
  caption: string,
  rows: readonly { name: string; amount: string; count: number; percent: number }[],
  extra?: { name: string; amount: string; count: number; percent: number } | null,
) {
  const all = extra ? [...rows, extra] : rows;
  return {
    caption,
    head: ["Tên", "Doanh thu", "Số đơn", "Tỷ lệ"],
    rows: all.map((r) => [r.name, formatVnd(r.amount), formatInteger(r.count), `${r.percent}%`]),
  };
}

export function BreakdownBlocks({
  data,
  block,
  venueFiltered,
  sportFiltered,
}: {
  data: AnalyticsBreakdown | undefined;
  block: BlockState;
  venueFiltered: boolean;
  sportFiltered: boolean;
}) {
  const state = stateOf(block, data !== undefined);
  const resolved =
    state === "ready" &&
    data &&
    data.venues.length === 0 &&
    data.sports.length === 0 &&
    data.courts.length === 0
      ? "empty"
      : state;
  const common = {
    state: resolved,
    errorTitle: BLOCK_ERROR_TITLES.breakdown,
    errorDescription: errorDescriptionOf(block),
    onRetry: block.onRetry,
    emptyMessage: NO_REVENUE_TEXT,
    skeleton: listSkeleton,
    busy: block.stale,
  } as const;

  const courts: BarListItem[] = data
    ? [
        ...rowsToItems(data.courts, (row) => row.venueName),
        ...(data.otherCourts
          ? [
              {
                key: "other",
                label: "Khác",
                hint: `${formatInteger(data.otherCourts.courtCount)} sân gộp`,
                valueText: formatVnd(data.otherCourts.amount),
                percentText: `${data.otherCourts.percent}%`,
                percent: data.otherCourts.percent,
                tone: "other" as const,
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      {!venueFiltered && (
        <ChartFrame
          id="by-venue"
          title="Doanh thu theo cụm sân"
          {...common}
          table={data ? breakdownTable("Doanh thu theo cụm sân", data.venues) : undefined}
        >
          {data && <BarList items={rowsToItems(data.venues)} />}
        </ChartFrame>
      )}
      {!sportFiltered && (
        <ChartFrame
          id="by-sport"
          title="Doanh thu theo môn"
          {...common}
          table={data ? breakdownTable("Doanh thu theo môn", data.sports) : undefined}
        >
          {data && <BarList items={rowsToItems(data.sports)} />}
        </ChartFrame>
      )}
      <ChartFrame
        id="by-court"
        title="Doanh thu theo sân con"
        subtitle={
          <p className="text-xs text-muted-foreground">
            10 sân cao nhất, còn lại gộp &quot;Khác&quot;
          </p>
        }
        {...common}
        table={
          data
            ? breakdownTable(
                "Doanh thu theo sân con",
                data.courts.map((c) => ({ ...c, name: `${c.name} (${c.venueName})` })),
                data.otherCourts ? { name: "Khác", ...data.otherCourts } : null,
              )
            : undefined
        }
      >
        {data && <BarList items={courts} />}
      </ChartFrame>
    </>
  );
}

// ---- Lấp đầy thứ × giờ -------------------------------------------------------------------------

export const NO_COURTS_TEXT = "Không có sân con phù hợp bộ lọc";
const hourText = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

export function OccupancyBlock({
  data,
  block,
}: {
  data: AnalyticsOccupancy | undefined;
  block: BlockState;
}) {
  const base = stateOf(block, data !== undefined);
  const state = base === "ready" && data && !data.hasActiveCourts ? "empty" : base;
  const days: HeatDay[] = (data?.days ?? []).map((d) => ({
    dayOfWeek: d.dayOfWeek,
    label: formatWeekday(d.dayOfWeek),
    dayCount: d.dayCount,
    cells: d.cells.map((c) => ({ hour: c.hour, rate: c.rate })),
  }));
  return (
    <ChartFrame
      id="occupancy-heatmap"
      title="Tỷ lệ lấp đầy theo thứ và khung giờ"
      subtitle={
        <p className="text-xs text-muted-foreground">Tính riêng cho các ngày cùng thứ trong kỳ</p>
      }
      state={state}
      errorTitle={BLOCK_ERROR_TITLES.occupancy}
      errorDescription={errorDescriptionOf(block)}
      onRetry={block.onRetry}
      emptyMessage={NO_COURTS_TEXT}
      skeleton={chartSkeleton}
      busy={block.stale}
      table={
        data
          ? {
              caption: "Tỷ lệ lấp đầy theo thứ (hàng) và khung giờ (cột)",
              head: ["Thứ", ...data.hours.map(hourText)],
              rows: data.days.map((d) => [
                d.dayCount === 0
                  ? `${formatWeekday(d.dayOfWeek)} (không có ngày trong kỳ)`
                  : formatWeekday(d.dayOfWeek),
                ...d.cells.map((c) =>
                  d.dayCount === 0 ? "—" : c.rate === null ? "Đóng cửa" : `${c.rate}%`,
                ),
              ]),
            }
          : undefined
      }
    >
      {data && <Heatmap hours={data.hours} days={days} />}
    </ChartFrame>
  );
}

// ---- Khách mới / quay lại ----------------------------------------------------------------------

export function CustomersBlock({
  data,
  block,
}: {
  data: AnalyticsCustomers | undefined;
  block: BlockState;
}) {
  // Nhãn theo độ chia API đã dùng (như TimeseriesBlock), không theo URL: đổi group chưa tải xong vẫn khớp dữ liệu
  const group: AnalyticsGroup = data?.group ?? "day";
  const points: StackPoint[] = (data?.points ?? []).map((p) => ({
    key: p.key,
    axisLabel: pointAxisLabel(p, group),
    summary: `${pointLabel(p, group)}: Khách mới ${formatInteger(p.newCustomers)}, Khách quay lại ${formatInteger(p.returningCustomers)}`,
    newCustomers: p.newCustomers,
    returningCustomers: p.returningCustomers,
  }));
  return (
    <ChartFrame
      id="customers"
      title="Khách mới và khách quay lại"
      subtitle={
        data ? (
          <p className="text-sm font-semibold tabular-nums">
            Khách mới {formatInteger(data.totals.newCustomers)} · Khách quay lại{" "}
            {formatInteger(data.totals.returningCustomers)}
          </p>
        ) : undefined
      }
      state={stateOf(block, data !== undefined)}
      errorTitle={BLOCK_ERROR_TITLES.customers}
      errorDescription={errorDescriptionOf(block)}
      onRetry={block.onRetry}
      emptyMessage="Chưa có khách trong kỳ này"
      skeleton={chartSkeleton}
      busy={block.stale}
      legend={[
        { label: "Khách quay lại", color: "chart-1", swatch: "bar" },
        { label: "Khách mới", color: "chart-4", swatch: "bar" },
      ]}
      note="Tổng cả kỳ đếm mỗi khách một lần nên có thể nhỏ hơn tổng các cột."
      table={
        data
          ? {
              caption: "Số khách mới và khách quay lại theo từng điểm",
              head: ["Kỳ", "Khách mới", "Khách quay lại"],
              rows: [
                ...data.points.map((p) => [
                  pointLabel(p, group),
                  formatInteger(p.newCustomers),
                  formatInteger(p.returningCustomers),
                ]),
                [
                  "Cả kỳ",
                  formatInteger(data.totals.newCustomers),
                  formatInteger(data.totals.returningCustomers),
                ],
              ],
            }
          : undefined
      }
    >
      <StackedBars points={points} />
    </ChartFrame>
  );
}

// ---- Chi phí theo danh mục ---------------------------------------------------------------------

export function CostCategoryBlock({
  summary,
  block,
  venueId,
}: {
  summary: AnalyticsSummary | undefined;
  block: BlockState;
  venueId: number | null;
}) {
  const cost = summary?.cost ?? null;
  const base = stateOf(block, summary !== undefined);
  const state = base === "ready" && cost && cost.byCategory.length === 0 ? "empty" : base;
  const total = cost?.value ?? "0";
  return (
    <ChartFrame
      id="cost-category"
      title="Chi phí theo danh mục"
      subtitle={<p className="text-xs text-muted-foreground">Phân bổ theo ngày từ chi phí tháng</p>}
      state={state}
      errorTitle={BLOCK_ERROR_TITLES.costCategory}
      errorDescription={errorDescriptionOf(block)}
      onRetry={block.onRetry}
      emptyMessage="Chưa nhập chi phí trong kỳ này"
      emptyAction={
        <Link
          href={`${EXPENSES_BASE}${venueId !== null ? `?venueId=${venueId}` : ""}`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2 focus-ring"
        >
          Nhập chi phí
        </Link>
      }
      skeleton={listSkeleton}
      busy={block.stale}
      table={
        cost
          ? {
              caption: "Chi phí theo danh mục trong kỳ",
              head: ["Danh mục", "Số tiền", "Tỷ lệ"],
              rows: cost.byCategory.map((c) => [
                expenseCategoryLabel(c.category),
                formatVnd(c.amount),
                `${sharePercent(c.amount, total)}%`,
              ]),
            }
          : undefined
      }
    >
      {cost && (
        <BarList
          items={cost.byCategory.map((c) => ({
            key: c.category,
            label: expenseCategoryLabel(c.category),
            valueText: formatVnd(c.amount),
            percentText: `${sharePercent(c.amount, total)}%`,
            percent: sharePercent(c.amount, total),
            tone: "cost" as const,
          }))}
        />
      )}
    </ChartFrame>
  );
}

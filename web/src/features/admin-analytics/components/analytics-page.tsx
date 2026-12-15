"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { PAGE_SPACING } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { isServerBusy } from "../errors";
import { useAnalyticsState } from "../use-analytics-state";
import { AnalyticsToolbar } from "./analytics-toolbar";
import {
  BreakdownBlocks,
  CostCategoryBlock,
  CustomersBlock,
  OccupancyBlock,
  TimeseriesBlock,
} from "./analytics-blocks";
import { CostNotices } from "./cost-notices";
import { KpiCards } from "./kpi-cards";

// /admin/analytics phía trình duyệt (design 4.2, FE-5..FE-7). Trạng thái URL + dữ liệu ở
// useAnalyticsState; trang ghép thanh công cụ và các khối độc lập (mỗi khối 4 trạng thái riêng). Thứ tự
// DOM theo điện thoại: chỉ số → cảnh báo chi phí → thời gian → cụm / môn / sân → lấp đầy → khách → chi
// phí theo danh mục. Từ 1024px: hai cột cho cặp (cụm | môn), (sân | danh mục).

export function AnalyticsPage() {
  const state = useAnalyticsState();
  const { filters, venues, sports, summary, timeseries, breakdown, occupancy, customers } = state;

  const noVenues = venues.data?.meta.total === 0;
  const loading = (pending: boolean) => state.hold || pending;
  const block = (q: {
    isPending: boolean;
    isError: boolean;
    refetch: () => unknown;
    isPlaceholderData: boolean;
    error: unknown;
  }) => ({
    loading: loading(q.isPending),
    error: q.isError,
    busy: isServerBusy(q.error),
    onRetry: () => void q.refetch(),
    stale: q.isPlaceholderData,
  });

  if (noVenues) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
          <Inbox className="size-10 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold">Chưa có cụm sân</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Thêm cụm sân đầu tiên để bắt đầu nhận đặt sân và xem thống kê.
          </p>
          <Button asChild className="h-11">
            <Link href="/admin/venues">Thêm cụm sân</Link>
          </Button>
        </div>
      </Shell>
    );
  }

  const notices = summary.data?.data.cost?.notices ?? [];

  return (
    <Shell>
      <AnalyticsToolbar
        params={filters}
        today={state.today}
        venues={venues.data?.data}
        venuesLoading={venues.isPending}
        venuesError={venues.isError}
        sports={sports.data}
        sportsLoading={sports.isPending}
        sportsError={sports.isError}
        updatedText={state.updatedText}
        refreshing={state.fetching}
        onChange={state.change}
        onRefresh={state.refresh}
      />
      <KpiCards
        summary={summary.data?.data}
        summaryLoading={loading(summary.isPending)}
        summaryError={summary.isError}
        onRetrySummary={() => void summary.refetch()}
        occupancy={occupancy.data?.data}
        occupancyLoading={loading(occupancy.isPending)}
        occupancyError={occupancy.isError}
        summaryBusy={isServerBusy(summary.error)}
        occupancyBusy={isServerBusy(occupancy.error)}
        occupancyStale={occupancy.isPlaceholderData}
        onRetryOccupancy={() => void occupancy.refetch()}
        compare={filters.compare}
        stale={summary.isPlaceholderData}
      />
      <CostNotices notices={notices} />
      <TimeseriesBlock
        data={timeseries.data?.data}
        block={block(timeseries)}
        compare={filters.compare}
      />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <BreakdownBlocks
          data={breakdown.data?.data}
          block={block(breakdown)}
          venueFiltered={filters.venueId !== null}
          sportFiltered={filters.sportId !== null}
        />
        {summary.data?.data.cost !== null && (
          <CostCategoryBlock
            summary={summary.data?.data}
            block={block(summary)}
            venueId={filters.venueId}
          />
        )}
      </div>
      <OccupancyBlock data={occupancy.data?.data} block={block(occupancy)} />
      <CustomersBlock data={customers.data?.data} block={block(customers)} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className={`flex w-full min-w-0 flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <h1 className="type-h1">Thống kê</h1>
      {children}
    </div>
  );
}

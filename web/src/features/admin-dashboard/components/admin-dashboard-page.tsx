"use client";

import { PAGE_SPACING } from "@/components/layout/page-header";
import type { ReactNode } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDashboardState } from "../use-dashboard-state";
import { DashboardHeader } from "./dashboard-header";
import { DashboardTitle } from "./dashboard-title";
import { OccupancyChart } from "./occupancy-chart";
import { OverdueCard } from "./overdue-card";
import { QuickLinks } from "./quick-links";
import { RevenueCards } from "./revenue-cards";
import { TodayStats } from "./today-stats";
import { UpcomingList } from "./upcoming-list";

// /admin phía trình duyệt (design 4.1, FE-3; wave2). Trạng thái URL + dữ liệu ở useDashboardState; trang
// ghép đầu trang (một thanh công cụ) và 6 khối độc lập (mỗi khối 4 trạng thái riêng, một khối lỗi
// không làm hỏng khối khác – BR-11). Thứ tự DOM theo điện thoại (thứ tự đọc 375px): doanh thu → việc
// quá hạn → hôm nay → sắp diễn ra → lấp đầy → lối tắt (chỉ dưới 1024px). Từ 1024px lưới 3 cột,
// `items-stretch`: hàng 2 lấp đầy (2/3) | hôm nay + việc quá hạn (1/3, giãn bằng thẻ biểu đồ);
// hàng 3 sắp diễn ra trọn hàng.

export function AdminDashboardPage() {
  const state = useDashboardState();
  const { venuesQuery, revenue, today, occupancy, overdue } = state;

  const noVenues = venuesQuery.data?.meta.total === 0;
  // Đang chuyển trang đăng nhập / chờ AreaGate / cụm 404 đang về "Tất cả": giữ skeleton
  const hold = state.blocked || state.venueMissing;
  const loading = (pending: boolean) => hold || pending;

  if (noVenues) {
    return (
      <DashboardShell>
        <div data-season-slot="page-head" data-season-frame="head-admin" className="relative">
          <DashboardTitle />
        </div>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
          <Inbox className="size-10 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold">Chưa có cụm sân</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Thêm cụm sân đầu tiên để bắt đầu nhận đặt sân và xem số liệu.
          </p>
          <Button asChild className="h-11">
            <Link href="/admin/venues">Thêm cụm sân</Link>
          </Button>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell>
      <DashboardHeader
        venues={venuesQuery.data?.data}
        venuesLoading={venuesQuery.isPending}
        venuesError={venuesQuery.isError}
        venueId={state.venueId}
        onSelectVenue={state.selectVenue}
        range={state.range}
        onRangeChange={state.selectRange}
        updatedText={state.updatedText}
        refreshing={state.fetching}
        onRefresh={state.refresh}
        serverTime={revenue.data?.meta.serverTime}
      />
      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch lg:gap-x-4 lg:gap-y-6">
        <div className="lg:col-span-3">
          <RevenueCards
            periods={revenue.data?.data.periods}
            loading={loading(revenue.isPending)}
            error={revenue.isError}
            onRetry={() => void revenue.refetch()}
          />
        </div>
        <div className="flex flex-col gap-4 lg:col-start-3 lg:row-start-2 lg:h-full">
          <OverdueCard
            count={overdue.data?.data.count}
            loading={loading(overdue.isPending)}
            error={overdue.isError}
            onRetry={() => void overdue.refetch()}
          />
          <div className="flex flex-col lg:order-first lg:flex-1">
            <TodayStats
              today={today.data?.data}
              loading={loading(today.isPending)}
              error={today.isError}
              onRetry={() => void today.refetch()}
            />
          </div>
        </div>
        <div className="lg:col-span-3 lg:row-start-3">
          <UpcomingList
            today={today.data?.data}
            venueId={state.venueId}
            loading={loading(today.isPending)}
            error={today.isError}
            onRetry={() => void today.refetch()}
          />
        </div>
        <div className="lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col">
          <OccupancyChart
            occupancy={occupancy.data?.data}
            loading={loading(occupancy.isPending)}
            error={occupancy.isError}
            stale={occupancy.isPlaceholderData}
            onRetry={() => void occupancy.refetch()}
          />
        </div>
        <QuickLinks today={today.data?.data.date} venueId={state.venueId} />
      </div>
    </DashboardShell>
  );
}

function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <div className={`flex w-full min-w-0 flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      {children}
    </div>
  );
}

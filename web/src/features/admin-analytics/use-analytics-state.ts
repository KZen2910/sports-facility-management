"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useIsFetching } from "@tanstack/react-query";
import { vnToday } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useSports, useVenueList } from "@/features/venues/api";
import { toast } from "@/lib/toast";
import {
  ANALYTICS_KEY,
  useAnalyticsBreakdown,
  useAnalyticsCustomers,
  useAnalyticsOccupancy,
  useAnalyticsSummary,
  useAnalyticsTimeseries,
  useRefreshAnalytics,
} from "./api";
import { FILTER_NOT_FOUND_TOAST, isFilterNotFound, isForbidden } from "./errors";
import { lastUpdatedText } from "./format";
import { analyticsHref, parseAnalyticsParams } from "./search-params";
import type { AnalyticsParams } from "./types";

// Trạng thái của /admin/analytics (design 4.3). URL là nguồn: tham số sai → replaceState bỏ đi (không
// báo lỗi), người dùng đổi bộ lọc → pushState. 5 khối + danh sách cụm / môn gọi song song ngay khi mở
// trang. 404 cụm / môn ở bất kỳ khối nào → toast một lần + bỏ tham số. 401 → /login?next= giữ query;
// 403 → router.refresh() để AreaGate hiện "Không có quyền".

export const VENUE_PAGE_SIZE = 50;

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

export function useAnalyticsState() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // "Hôm nay" theo giờ VN, đọc một lần khi mở trang (kỳ nhanh không đổi giữa chừng)
  const [today] = useState(() => vnToday());
  const params = parseAnalyticsParams(searchParams, today);
  const { needsCleanup, ...filters } = params;

  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: VENUE_PAGE_SIZE });
  const sports = useSports();
  const summary = useAnalyticsSummary(filters);
  const timeseries = useAnalyticsTimeseries(filters);
  const breakdown = useAnalyticsBreakdown(filters);
  const occupancy = useAnalyticsOccupancy(filters);
  const customers = useAnalyticsCustomers(filters);
  const refreshAll = useRefreshAnalytics();
  const blocks = [summary, timeseries, breakdown, occupancy, customers];
  const fetching =
    useIsFetching({ queryKey: ANALYTICS_KEY }) > 0 || blocks.some((q) => q.isFetching);

  const canonicalHref = analyticsHref(filters);
  useEffect(() => {
    if (needsCleanup) replaceUrl(canonicalHref);
  }, [needsCleanup, canonicalHref]);

  const errors = [...blocks.map((q) => q.error), venues.error, sports.error];
  const authRedirect = useAuthRedirect(errors.find((e) => e !== null) ?? null);
  const forbidden = errors.some(isForbidden);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const filterMissing =
    (filters.venueId !== null || filters.sportId !== null) &&
    blocks.some((q) => isFilterNotFound(q.error));
  const withoutFilters = analyticsHref({ ...filters, venueId: null, sportId: null });
  const filterMarker = `${filters.venueId}-${filters.sportId}`;
  const notified = useRef<string | null>(null);
  useEffect(() => {
    if (!filterMissing) return;
    if (notified.current !== filterMarker) {
      notified.current = filterMarker;
      toast.error(FILTER_NOT_FOUND_TOAST);
    }
    replaceUrl(withoutFilters);
  }, [filterMissing, filterMarker, withoutFilters]);

  const change = (patch: Partial<AnalyticsParams>) =>
    pushUrl(analyticsHref({ ...filters, ...patch }));

  return {
    filters,
    today,
    venues,
    sports,
    summary,
    timeseries,
    breakdown,
    occupancy,
    customers,
    /** Đang chuyển trang đăng nhập / chờ AreaGate / bộ lọc 404 đang về "Tất cả": các khối giữ skeleton. */
    hold: authRedirect || forbidden || filterMissing,
    fetching,
    updatedText: lastUpdatedText([...blocks.map((q) => q.data?.meta.serverTime)]),
    refresh: () => void refreshAll(),
    change,
  };
}

export type AnalyticsState = ReturnType<typeof useAnalyticsState>;

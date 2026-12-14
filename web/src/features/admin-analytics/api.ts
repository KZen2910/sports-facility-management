"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { rangeApiQuery } from "./search-params";
import type {
  AnalyticsBreakdown,
  AnalyticsCustomers,
  AnalyticsOccupancy,
  AnalyticsParams,
  AnalyticsResponse,
  AnalyticsSummary,
  AnalyticsTimeseries,
} from "./types";

// Dữ liệu trang Thống kê (design 4.3). Mỗi khối một hook, key chỉ chứa tham số khối đó dùng: đổi độ
// chia chỉ tải lại A2 và A5. Key gốc "admin-analytics" (startSession xoá hết khi đổi tài khoản vì
// startSession.removeQueries xoá mọi key trừ ["me"]). staleTime 0, cache no-store, KHÔNG
// refetchInterval: số liệu chỉ làm mới khi bấm "Làm mới". 401 / 403 / 404 do trang xử lý.

export const ANALYTICS_KEY = ["admin-analytics"] as const;

type RangeParams = Pick<AnalyticsParams, "from" | "to" | "venueId" | "sportId">;
type GroupedParams = RangeParams & Pick<AnalyticsParams, "group">;

const rangeKey = (p: RangeParams) => ({
  from: p.from,
  to: p.to,
  venueId: p.venueId,
  sportId: p.sportId,
});

export const analyticsKeys = {
  summary: (p: RangeParams) => [...ANALYTICS_KEY, "summary", rangeKey(p)] as const,
  timeseries: (p: GroupedParams & Pick<AnalyticsParams, "compare">) =>
    [
      ...ANALYTICS_KEY,
      "timeseries",
      { ...rangeKey(p), group: p.group, compare: p.compare },
    ] as const,
  breakdown: (p: RangeParams) => [...ANALYTICS_KEY, "breakdown", rangeKey(p)] as const,
  occupancy: (p: RangeParams) => [...ANALYTICS_KEY, "occupancy", rangeKey(p)] as const,
  customers: (p: GroupedParams) =>
    [...ANALYTICS_KEY, "customers", { ...rangeKey(p), group: p.group }] as const,
};

const get = <T>(path: string, signal: AbortSignal) =>
  apiFetch<AnalyticsResponse<T>>(path, { signal, cache: "no-store" });

const groupedQuery = (p: GroupedParams, extra: Record<string, string> = {}): string => {
  const search = new URLSearchParams(rangeApiQuery(p));
  search.set("group", p.group);
  for (const [key, value] of Object.entries(extra)) search.set(key, value);
  return search.toString();
};

export function useAnalyticsSummary(p: RangeParams) {
  return useQuery({
    queryKey: analyticsKeys.summary(p),
    queryFn: ({ signal }) =>
      get<AnalyticsSummary>(`/api/admin/analytics/summary?${rangeApiQuery(p)}`, signal),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsTimeseries(p: GroupedParams & Pick<AnalyticsParams, "compare">) {
  return useQuery({
    queryKey: analyticsKeys.timeseries(p),
    queryFn: ({ signal }) =>
      get<AnalyticsTimeseries>(
        `/api/admin/analytics/timeseries?${groupedQuery(p, { compare: p.compare ? "1" : "0" })}`,
        signal,
      ),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsBreakdown(p: RangeParams) {
  return useQuery({
    queryKey: analyticsKeys.breakdown(p),
    queryFn: ({ signal }) =>
      get<AnalyticsBreakdown>(`/api/admin/analytics/breakdown?${rangeApiQuery(p)}`, signal),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsOccupancy(p: RangeParams) {
  return useQuery({
    queryKey: analyticsKeys.occupancy(p),
    queryFn: ({ signal }) =>
      get<AnalyticsOccupancy>(`/api/admin/analytics/occupancy?${rangeApiQuery(p)}`, signal),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsCustomers(p: GroupedParams) {
  return useQuery({
    queryKey: analyticsKeys.customers(p),
    queryFn: ({ signal }) =>
      get<AnalyticsCustomers>(`/api/admin/analytics/customers?${groupedQuery(p)}`, signal),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/** "Làm mới": tải lại mọi khối đang hiện (AC-02.8). */
export function useRefreshAnalytics() {
  const queryClient = useQueryClient();
  return () => queryClient.refetchQueries({ queryKey: ANALYTICS_KEY, type: "active" });
}

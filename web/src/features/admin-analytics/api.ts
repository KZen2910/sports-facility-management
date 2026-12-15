"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { isServerBusy } from "./errors";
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
// refetchInterval và KHÔNG làm mới khi quay lại tab / cửa sổ (refetchOnWindowFocus: false): số liệu chỉ
// làm mới khi bấm "Làm mới" (AC-02.8). 401 / 403 / 404 do trang xử lý. API bận (429 TOO_MANY_REQUESTS /
// 503 SERVER_BUSY) thì thử lại tối đa 2 lần, lùi 1 s rồi 2 s; hết lượt thì khối hiện "Hệ thống đang bận"
// kèm nút Thử lại (TB-1); các mã lỗi khác giữ quy tắc chung (4xx không thử lại, mạng / 5xx tối đa 2 lần).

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

const BUSY_RETRIES = 2;

/** Lùi thời gian khi thử lại: 1 s rồi 2 s. */
export const analyticsRetryDelay = (attempt: number): number => Math.min(1000 * 2 ** attempt, 4000);

/**
 * Tuỳ chọn chung của 5 truy vấn thống kê. Mã "đang bận" thử lại tối đa BUSY_RETRIES lần; mã khác theo
 * quy tắc mặc định của QueryClient (provider: 4xx không thử lại, mạng / 5xx tối đa 2 lần).
 */
function useSharedOptions() {
  const queryClient = useQueryClient();
  return {
    staleTime: 0,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retryDelay: analyticsRetryDelay,
    retry: (failureCount: number, error: unknown): boolean => {
      if (isServerBusy(error)) return failureCount < BUSY_RETRIES;
      const base = queryClient.getDefaultOptions().queries?.retry;
      if (typeof base === "function") return base(failureCount, error as never);
      if (typeof base === "number") return failureCount < base;
      return base ?? failureCount < 3;
    },
  } as const;
}

const get = <T>(path: string, signal: AbortSignal) =>
  apiFetch<AnalyticsResponse<T>>(path, { signal, cache: "no-store" });

const groupedQuery = (p: GroupedParams, extra: Record<string, string> = {}): string => {
  const search = new URLSearchParams(rangeApiQuery(p));
  search.set("group", p.group);
  for (const [key, value] of Object.entries(extra)) search.set(key, value);
  return search.toString();
};

export function useAnalyticsSummary(p: RangeParams) {
  const shared = useSharedOptions();
  return useQuery({
    queryKey: analyticsKeys.summary(p),
    queryFn: ({ signal }) =>
      get<AnalyticsSummary>(`/api/admin/analytics/summary?${rangeApiQuery(p)}`, signal),
    ...shared,
  });
}

export function useAnalyticsTimeseries(p: GroupedParams & Pick<AnalyticsParams, "compare">) {
  const shared = useSharedOptions();
  return useQuery({
    queryKey: analyticsKeys.timeseries(p),
    queryFn: ({ signal }) =>
      get<AnalyticsTimeseries>(
        `/api/admin/analytics/timeseries?${groupedQuery(p, { compare: p.compare ? "1" : "0" })}`,
        signal,
      ),
    ...shared,
  });
}

export function useAnalyticsBreakdown(p: RangeParams) {
  const shared = useSharedOptions();
  return useQuery({
    queryKey: analyticsKeys.breakdown(p),
    queryFn: ({ signal }) =>
      get<AnalyticsBreakdown>(`/api/admin/analytics/breakdown?${rangeApiQuery(p)}`, signal),
    ...shared,
  });
}

export function useAnalyticsOccupancy(p: RangeParams) {
  const shared = useSharedOptions();
  return useQuery({
    queryKey: analyticsKeys.occupancy(p),
    queryFn: ({ signal }) =>
      get<AnalyticsOccupancy>(`/api/admin/analytics/occupancy?${rangeApiQuery(p)}`, signal),
    ...shared,
  });
}

export function useAnalyticsCustomers(p: GroupedParams) {
  const shared = useSharedOptions();
  return useQuery({
    queryKey: analyticsKeys.customers(p),
    queryFn: ({ signal }) =>
      get<AnalyticsCustomers>(`/api/admin/analytics/customers?${groupedQuery(p)}`, signal),
    ...shared,
  });
}

/** "Làm mới": tải lại mọi khối đang hiện (AC-02.8). */
export function useRefreshAnalytics() {
  const queryClient = useQueryClient();
  return () => queryClient.refetchQueries({ queryKey: ANALYTICS_KEY, type: "active" });
}

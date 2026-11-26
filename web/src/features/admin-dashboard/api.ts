"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  DashboardOccupancy,
  DashboardOverdue,
  DashboardRange,
  DashboardResponse,
  DashboardRevenue,
  DashboardToday,
} from "./types";

// Dữ liệu trang tổng quan (design 4.3). Mỗi khối một hook, query key chỉ chứa tham số khối đó dùng:
// đổi khoảng chỉ tải lại lấp đầy, đổi cụm không tải lại việc quá hạn (BR-11, BR-12). Key gốc
// "admin-dashboard" (startSession xoá khi đổi tài khoản – khối Sắp diễn ra có họ tên khách).
// staleTime 0, cache no-store, không refetchInterval (số liệu chỉ làm mới khi bấm "Làm mới").
// 401 / 403 do trang xử lý (useAuthRedirect, router.refresh).

export const DASHBOARD_KEY = ["admin-dashboard"] as const;
export const dashboardKeys = {
  revenue: (venueId: number | null) => [...DASHBOARD_KEY, "revenue", venueId] as const,
  today: (venueId: number | null) => [...DASHBOARD_KEY, "today", venueId] as const,
  occupancy: (venueId: number | null, range: DashboardRange) =>
    [...DASHBOARD_KEY, "occupancy", venueId, range] as const,
  overdue: () => [...DASHBOARD_KEY, "overdue"] as const,
};

type OccupancyKey = ReturnType<typeof dashboardKeys.occupancy>;

/**
 * venueId trong key của dashboardKeys.occupancy. Đặt ngay cạnh dashboardKeys: đổi thứ tự phần tử
 * của key thì kiểu tuple báo lỗi ở đây (và api.test.ts bắt), không âm thầm đọc sai chỉ số.
 */
export const occupancyKeyVenueId = (key: OccupancyKey): number | null => key[2];

const venueSearch = (venueId: number | null, extra: Record<string, string> = {}): string => {
  const search = new URLSearchParams(extra);
  if (venueId !== null) search.set("venueId", String(venueId));
  const text = search.toString();
  return text ? `?${text}` : "";
};

const get = <T>(path: string, signal: AbortSignal) =>
  apiFetch<DashboardResponse<T>>(path, { signal, cache: "no-store" });

export function useDashboardRevenue(venueId: number | null) {
  return useQuery({
    queryKey: dashboardKeys.revenue(venueId),
    queryFn: ({ signal }) =>
      get<DashboardRevenue>(`/api/admin/dashboard/revenue${venueSearch(venueId)}`, signal),
    staleTime: 0,
  });
}

export function useDashboardToday(venueId: number | null) {
  return useQuery({
    queryKey: dashboardKeys.today(venueId),
    queryFn: ({ signal }) =>
      get<DashboardToday>(`/api/admin/dashboard/today${venueSearch(venueId)}`, signal),
    staleTime: 0,
  });
}

export function useDashboardOccupancy(venueId: number | null, range: DashboardRange) {
  return useQuery({
    queryKey: dashboardKeys.occupancy(venueId, range),
    queryFn: ({ signal }) =>
      get<DashboardOccupancy>(
        `/api/admin/dashboard/occupancy${venueSearch(venueId, { range: String(range) })}`,
        signal,
      ),
    staleTime: 0,
    // Đổi khoảng 7 ↔ 30 giữ biểu đồ cũ (mờ, aria-busy), không nháy skeleton (AC-03.2). Đổi cụm
    // thì không giữ: hiện skeleton để khỏi nhìn nhầm số của cụm trước.
    placeholderData: (previous, previousQuery) =>
      previousQuery && occupancyKeyVenueId(previousQuery.queryKey) === venueId
        ? previous
        : undefined,
  });
}

export function useDashboardOverdue() {
  return useQuery({
    queryKey: dashboardKeys.overdue(),
    queryFn: ({ signal }) => get<DashboardOverdue>("/api/admin/dashboard/overdue-tasks", signal),
    staleTime: 0,
  });
}

/** "Làm mới": tải lại mọi khối đang hiện (AC-04.3). */
export function useRefreshDashboard() {
  const queryClient = useQueryClient();
  return () => queryClient.refetchQueries({ queryKey: DASHBOARD_KEY, type: "active" });
}

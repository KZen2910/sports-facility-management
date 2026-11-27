"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useIsFetching } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useVenueList } from "@/features/venues/api";
import {
  DASHBOARD_KEY,
  useDashboardOccupancy,
  useDashboardOverdue,
  useDashboardRevenue,
  useDashboardToday,
  useRefreshDashboard,
} from "./api";
import { VENUE_NOT_FOUND_TOAST, isForbidden, isVenueNotFound } from "./errors";
import { lastUpdatedText } from "./format";
import { dashboardHref, parseDashboardParams } from "./search-params";
import type { DashboardRange } from "./types";

// Trạng thái của /admin (design 4.3). URL là nguồn: cụm + khoảng đọc mềm, tham số sai → replaceState
// bỏ đi (không báo lỗi). Đổi cụm / khoảng → pushState (trang force-dynamic, server không render lại;
// Next đồng bộ useSearchParams). 4 khối + danh sách cụm gọi song song ngay khi mở trang (không chờ
// nhau). API trả 404 VENUE_NOT_FOUND ở bất kỳ khối nào → toast một lần + bỏ venueId (các khối tự tải
// lại với "Tất cả"). 401 → /login?next= giữ nguyên query; 403 → router.refresh() để AreaGate hiện
// "Không có quyền".

/** Danh sách cụm cho ô chọn: tối đa 50 cụm (pageSize tối đa của API, TL-8), gồm cả cụm ngừng. */
export const VENUE_PAGE_SIZE = 50;

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

export function useDashboardState() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { venueId, range, needsCleanup } = parseDashboardParams(searchParams);

  const venuesQuery = useVenueList({
    q: "",
    status: "all",
    page: 1,
    pageSize: VENUE_PAGE_SIZE,
  });
  const revenue = useDashboardRevenue(venueId);
  const today = useDashboardToday(venueId);
  const occupancy = useDashboardOccupancy(venueId, range);
  const overdue = useDashboardOverdue();
  const refreshAll = useRefreshDashboard();
  // useIsFetching chỉ tăng sau khi query bắt đầu tải (sau effect); isFetching của từng query đã đúng
  // ngay lần render đầu (kết quả "lạc quan") nên nút Làm mới khoá cả lúc vừa mở trang
  const fetching =
    useIsFetching({ queryKey: DASHBOARD_KEY }) > 0 ||
    [revenue, today, occupancy, overdue].some((q) => q.isFetching);

  // Tham số sai / lặp → ghi lại URL sạch (replace, không thêm lịch sử)
  useEffect(() => {
    if (needsCleanup) replaceUrl(dashboardHref({ venueId, range }));
  }, [needsCleanup, venueId, range]);

  // --- Lỗi phiên / quyền ---
  const errors = [revenue.error, today.error, occupancy.error, overdue.error, venuesQuery.error];
  const authRedirect = useAuthRedirect(errors.find((e) => e !== null) ?? null);
  const forbidden = errors.some(isForbidden);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  // --- Cụm không tồn tại: toast một lần rồi về tất cả cụm ---
  const venueMissing = useVenueNotFoundFallback(venueId, range, [
    revenue.error,
    today.error,
    occupancy.error,
  ]);

  const serverTimes = [revenue.data, today.data, occupancy.data, overdue.data].map(
    (d) => d?.meta.serverTime,
  );

  return {
    venueId,
    range,
    venuesQuery,
    revenue,
    today,
    occupancy,
    overdue,
    /** Đang chuyển trang đăng nhập / chờ AreaGate: các khối giữ skeleton. */
    blocked: authRedirect || forbidden,
    /** Cụm 404 đang về "Tất cả": các khối giữ skeleton thay vì hiện lỗi. */
    venueMissing,
    updatedText: lastUpdatedText(serverTimes),
    fetching,
    refresh: () => void refreshAll(),
    selectVenue: (id: number | null) => pushUrl(dashboardHref({ venueId: id, range })),
    selectRange: (next: DashboardRange) => pushUrl(dashboardHref({ venueId, range: next })),
  };
}

/**
 * Cụm trên URL không tồn tại (một khối theo cụm trả 404 VENUE_NOT_FOUND): toast đúng một lần cho mỗi
 * venueId rồi replaceState bỏ venueId (các khối tự tải lại với "Tất cả"). Trả true trong lúc đang về
 * "Tất cả" để trang giữ skeleton thay vì hiện lỗi.
 */
function useVenueNotFoundFallback(
  venueId: number | null,
  range: DashboardRange,
  blockErrors: readonly unknown[],
): boolean {
  const venueMissing = venueId !== null && blockErrors.some(isVenueNotFound);
  const notifiedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!venueMissing || venueId === null) return;
    if (notifiedFor.current !== venueId) {
      notifiedFor.current = venueId;
      toast.error(VENUE_NOT_FOUND_TOAST);
    }
    replaceUrl(dashboardHref({ venueId: null, range }));
  }, [venueMissing, venueId, range]);
  return venueMissing;
}

export type DashboardState = ReturnType<typeof useDashboardState>;

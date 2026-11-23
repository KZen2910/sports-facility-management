"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { STAFF_KEY } from "@/features/staff-schedule/api";
import { apiFetch } from "@/lib/api";
import { isStaleCancelError } from "./errors";
import { adminBookingsQuery, type AdminBookingsParams } from "./search-params";
import type {
  AdminBookingDetailResponse,
  AdminBookingsResponse,
  AdminCalendarResponse,
  CancelSeriesResponse,
} from "./types";

// Dữ liệu của /admin/bookings, /admin/calendar (design 4.4). Mọi key bắt đầu bằng "admin-bookings"
// (không phải "me"): startSession xoá khi người khác đăng nhập trên cùng trình duyệt, không lộ số
// điện thoại / email khách của phiên trước. Sau khi huỷ chỉ cần invalidate một tiền tố để danh sách,
// chi tiết và lịch cùng tải lại. 401 / 403 do trang xử lý (useAuthRedirect, router.refresh).

export const ADMIN_BOOKINGS_KEY = ["admin-bookings"] as const;
export const adminBookingsListKey = (params: AdminBookingsParams) =>
  [...ADMIN_BOOKINGS_KEY, "list", params] as const;
export const adminBookingKey = (id: number) => [...ADMIN_BOOKINGS_KEY, "detail", id] as const;
/** `week` null = "tuần này" theo giờ máy chủ (chưa biết ngày trước khi API trả weekStart). */
export const adminCalendarKey = (venueId: number, week: string | null) =>
  [...ADMIN_BOOKINGS_KEY, "calendar", venueId, week ?? "current"] as const;

export function useAdminBookings(params: AdminBookingsParams) {
  return useQuery({
    queryKey: adminBookingsListKey(params),
    queryFn: ({ signal }) => {
      const query = adminBookingsQuery(params);
      return apiFetch<AdminBookingsResponse>(`/api/admin/bookings${query ? `?${query}` : ""}`, {
        signal,
        cache: "no-store",
      });
    },
    staleTime: 0,
    // Đổi trang / bộ lọc giữ bảng cũ (mờ, aria-busy) tới khi có dữ liệu mới, không nháy skeleton
    placeholderData: keepPreviousData,
  });
}

export function useAdminBooking(id: number | null) {
  return useQuery({
    queryKey: adminBookingKey(id ?? 0),
    queryFn: ({ signal }) =>
      apiFetch<AdminBookingDetailResponse>(`/api/admin/bookings/${id}`, {
        signal,
        cache: "no-store",
      }),
    // Mã sai dạng → không gọi API (AC-02.3)
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useAdminCalendar(venueId: number | null, week: string | null) {
  return useQuery({
    queryKey: adminCalendarKey(venueId ?? 0, week),
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ venueId: String(venueId) });
      if (week) query.set("week", week);
      return apiFetch<AdminCalendarResponse>(`/api/admin/calendar?${query}`, {
        signal,
        cache: "no-store",
      });
    },
    enabled: venueId !== null,
    // 10 giây: lịch "tuần này" chép sang key tuần cụ thể khi URL ghi weekStart không phải tải lại.
    // Sau khi huỷ vẫn tải lại ngay (invalidateQueries bỏ qua staleTime).
    staleTime: 10_000,
    // Không giữ lịch cũ khi đổi cụm / tuần: hiện skeleton, tránh nhìn nhầm (4.4)
  });
}

/**
 * Sau khi huỷ (thành công, hoặc đơn đã đổi: 404 / 409 / 422): tải lại danh sách, chi tiết, lịch
 * tổng, lịch nhân viên và lưới giờ trống công khai (đã có trong bộ nhớ).
 */
export const refreshAfterCancel = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ADMIN_BOOKINGS_KEY }),
    queryClient.invalidateQueries({ queryKey: STAFF_KEY }),
    queryClient.invalidateQueries({ queryKey: ["public", "availability"] }),
  ]);

type CancelVariables = { id: number; reason: string };

export const cancelAdminBooking = ({ id, reason }: CancelVariables) =>
  apiFetch<AdminBookingDetailResponse>(`/api/admin/bookings/${id}/cancel`, {
    method: "POST",
    json: { reason },
  });

export const cancelAdminSeries = ({ id, reason }: CancelVariables) =>
  apiFetch<CancelSeriesResponse>(`/api/admin/recurring-bookings/${id}/cancel`, {
    method: "POST",
    json: { reason },
  });

/** Khoá chung của 2 mutation huỷ: bảng chi tiết biết đang gửi (useIsMutating) để Esc không đóng hộp. */
export const ADMIN_CANCEL_MUTATION_KEY = [...ADMIN_BOOKINGS_KEY, "cancel"] as const;

function useCancelMutation<T>(mutationFn: (v: CancelVariables) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ADMIN_CANCEL_MUTATION_KEY,
    mutationFn,
    onSuccess: () => {
      void refreshAfterCancel(queryClient);
    },
    onError: (error) => {
      // Lỗi tạm thời (mạng, 5xx) không tải lại: hộp còn mở, đơn chưa đổi
      if (isStaleCancelError(error)) void refreshAfterCancel(queryClient);
    },
  });
}

export const useCancelBooking = () => useCancelMutation(cancelAdminBooking);
export const useCancelSeries = () => useCancelMutation(cancelAdminSeries);

"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { isStaleUndoError } from "@/features/booking-status/errors";
import type { UndoCheckInVariables } from "@/features/booking-status/types";
import { useStatusMutation } from "@/features/booking-status/use-status-mutation";
import { apiFetch, isApiError } from "@/lib/api";
import type {
  CheckInResponse,
  StaffBooking,
  StaffScheduleResponse,
  StaffVenuesResponse,
  UndoCheckInResponse,
} from "./types";

// Dữ liệu của /staff (design staff-schedule 4.3). Key bắt đầu bằng "staff" (không phải "me"):
// startSession xoá khi người khác đăng nhập trên cùng trình duyệt, không lộ số điện thoại khách của
// phiên trước. Polling 60 giây chỉ khi tab đang hiển thị (BR-12, Q13).

export const STAFF_KEY = ["staff"] as const;
export const STAFF_VENUES_KEY = [...STAFF_KEY, "venues"] as const;
export const staffScheduleKey = (slug: string) => [...STAFF_KEY, "schedule", slug] as const;

export const SCHEDULE_REFETCH_MS = 60_000;

export function useStaffVenues() {
  return useQuery({
    queryKey: STAFF_VENUES_KEY,
    queryFn: ({ signal }) =>
      apiFetch<StaffVenuesResponse>("/api/staff/venues", { signal, cache: "no-store" }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * @param onVenueNotFound gọi khi API trả 404 VENUE_NOT_FOUND (bị gỡ khỏi cụm giữa chừng, AC-02.5)
 *   để trang bỏ cụm đó và về cụm khác.
 */
export function useStaffSchedule(slug: string | null, onVenueNotFound?: (slug: string) => void) {
  return useQuery({
    queryKey: staffScheduleKey(slug ?? ""),
    queryFn: async ({ signal }) => {
      const path = `/api/staff/venues/${encodeURIComponent(slug ?? "")}/schedule`;
      try {
        return await apiFetch<StaffScheduleResponse>(path, { signal, cache: "no-store" });
      } catch (error) {
        if (slug && isApiError(error) && error.code === "VENUE_NOT_FOUND") onVenueNotFound?.(slug);
        throw error;
      }
    },
    // Không gọi lịch khi chưa chọn được cụm hợp lệ (cụm không được gán: không gửi slug đó, AC-02.2)
    enabled: slug !== null,
    staleTime: 0,
    refetchInterval: SCHEDULE_REFETCH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    // Không giữ dữ liệu cụm cũ khi đổi cụm: hiện skeleton, tránh nhìn nhầm lịch (4.3)
  });
}

/**
 * Sau check-in / hoàn tác check-in thành công: thay đơn trong cache bằng bản máy chủ vừa trả (khối đổi
 * ngay, tóm tắt x/y chỉnh theo, không chờ 60 giây), rồi tải lại lịch từ máy chủ (BR-12). Đây là kết quả
 * THẬT của máy chủ, không phải cập nhật lạc quan (lớp phủ lạc quan nằm ở booking-status).
 */
export function applyCheckedIn(queryClient: QueryClient, slug: string, booking: StaffBooking) {
  queryClient.setQueryData<StaffScheduleResponse>(staffScheduleKey(slug), (old) => {
    if (!old) return old;
    let previous: StaffBooking | undefined;
    const courts = old.data.courts.map((court) => ({
      ...court,
      bookings: court.bookings.map((item) => {
        if (item.id !== booking.id) return item;
        previous = item;
        return booking;
      }),
    }));
    if (!previous) return old;
    const delta =
      (booking.status === "CHECKED_IN" ? 1 : 0) - (previous.status === "CHECKED_IN" ? 1 : 0);
    return {
      ...old,
      data: {
        ...old.data,
        courts,
        summary: { ...old.data.summary, checkedIn: old.data.summary.checkedIn + delta },
      },
    };
  });
  void queryClient.invalidateQueries({ queryKey: staffScheduleKey(slug) });
}

/** Mọi lịch đã tải (trang quét mã không biết đang xem cụm nào). */
const refreshAllSchedules = (queryClient: QueryClient) => {
  void queryClient.invalidateQueries({ queryKey: [...STAFF_KEY, "schedule"] });
};

export type CheckInVariables = { bookingId: number };

export const checkInBooking = ({ bookingId }: CheckInVariables): Promise<CheckInResponse> =>
  apiFetch<CheckInResponse>(`/api/staff/bookings/${bookingId}/check-in`, { method: "POST" });

/** Hoàn tác check-in: body chỉ có `eventId` (ux-power 2.7). */
export const undoCheckInBooking = ({
  bookingId,
  eventId,
}: UndoCheckInVariables): Promise<UndoCheckInResponse> =>
  apiFetch<UndoCheckInResponse>(`/api/staff/bookings/${bookingId}/check-in/undo`, {
    method: "POST",
    json: { eventId },
  });

/**
 * Check-in có lớp phủ lạc quan (khoá ["booking-status","check-in"]): khối đổi "Đã nhận sân", "Đã nhận
 * sân x/y" tăng ngay; lỗi → về như cũ. `slug` rỗng (trang quét mã) → chỉ tải lại mọi lịch.
 */
export function useCheckIn(slug?: string) {
  return useStatusMutation({
    action: "check-in",
    mutationFn: checkInBooking,
    onApplied: (queryClient, { data }) =>
      slug ? applyCheckedIn(queryClient, slug, data) : refreshAllSchedules(queryClient),
  });
}

/** Hoàn tác check-in (≤ 30 giây, cùng người). Lỗi 404 / 422: tải lại để khối hiện đúng thực tế. */
export function useUndoCheckIn(slug?: string) {
  return useStatusMutation({
    action: "check-in-undo",
    mutationFn: undoCheckInBooking,
    onApplied: (queryClient, { data }) =>
      slug ? applyCheckedIn(queryClient, slug, data) : refreshAllSchedules(queryClient),
    onFailed: (queryClient, error) => {
      if (isStaleUndoError(error)) void refreshAllSchedules(queryClient);
    },
  });
}

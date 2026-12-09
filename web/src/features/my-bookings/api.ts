"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { RecurringView } from "@/features/booking/types";
import { availabilityKey, venueAvailabilityKey } from "@/features/browse/api";
import { vnDateOf } from "@/features/browse/dates";
import { applyPendingToMyBookings } from "@/features/booking-status/pending";
import { isStaleUndoError } from "@/features/booking-status/errors";
import type { UndoCancelVariables, UndoInfo } from "@/features/booking-status/types";
import { useStatusMutation } from "@/features/booking-status/use-status-mutation";
import { apiFetch } from "@/lib/api";
import type { MyBooking, MyBookingTab, MyBookingsResponse } from "./types";

// Dữ liệu của /account/bookings (design my-account 4.1).
// Query key KHÔNG bắt đầu bằng "me": startSession (features/auth/hooks.ts) chỉ giữ lại đúng query
// ["me"] khi người khác đăng nhập trên cùng trình duyệt; key "my-bookings" bị xoá nên
// không lộ đơn của phiên trước (TC-117, TC-129).

export const MY_BOOKINGS_KEY = ["my-bookings"] as const;

export const myBookingsKey = (tab: MyBookingTab, page: number) =>
  [...MY_BOOKINGS_KEY, tab, page] as const;

export function useMyBookings(tab: MyBookingTab, page: number) {
  return useQuery({
    queryKey: myBookingsKey(tab, page),
    queryFn: async ({ signal }): Promise<MyBookingsResponse> => {
      const query = new URLSearchParams({ tab, page: String(page) });
      return apiFetch<MyBookingsResponse>(`/api/me/bookings?${query}`, {
        signal,
        cache: "no-store",
      });
    },
    // Đơn đổi theo thời gian (sắp tới → đã qua, hết hạn huỷ): luôn tươi khi mở / quay lại trang
    staleTime: 0,
    // Đổi TRANG giữ danh sách cũ tới khi có dữ liệu mới (không nháy rỗng, TC-123). Đổi TAB thì hiện
    // skeleton: đơn của tab cũ dưới nhãn tab mới dễ gây nhầm.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === tab ? keepPreviousData(previous) : undefined,
  });
}

/**
 * Sau khi huỷ / hoàn tác huỷ: ghi trạng thái máy chủ vừa trả vào cache (đơn rời tab "Sắp tới" hay tab
 * "Đã huỷ", tổng số theo), rồi tải lại cả 3 tab và lưới giờ trống của đúng ngày VN của giờ bắt đầu
 * (trang cụm sân, trang đặt sân thấy ô trống, BR-08).
 */
export function applyCancelled(queryClient: QueryClient, booking: MyBooking) {
  const map = new Map([[booking.id, booking.status]]);
  // Bỏ qua cache của chuỗi (cùng tiền tố, dữ liệu khác dạng); nó được tải lại khi mở hộp
  queryClient.setQueriesData<MyBookingsResponse>(
    { queryKey: MY_BOOKINGS_KEY, predicate: (query) => query.queryKey[1] !== "recurring" },
    (old) => {
      if (!old) return old;
      // `[booking]` làm `restores`: đơn vừa hoàn tác được chèn lại tab "Sắp tới" đúng thứ tự, tổng cộng lại
      const moved = applyPendingToMyBookings(old, old.meta.tab, map, [booking]);
      return {
        ...moved,
        data: moved.data.map((item) => (item.id === booking.id ? booking : item)),
      };
    },
  );
  void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
  void queryClient.invalidateQueries({
    queryKey: availabilityKey(booking.venue.slug, vnDateOf(booking.startAt)),
  });
}

/** Huỷ một đơn: trả `undo` để hiện toast "Hoàn tác" và `meta.serverTime` để đếm hạn (ux-power 2.3). */
export type CancelMyBookingResponse = {
  data: MyBooking & { undo: UndoInfo };
  meta: { serverTime: string };
};

export type MyBookingResponse = { data: MyBooking; meta: { serverTime: string } };

export const cancelMyBooking = ({ bookingId }: { bookingId: number }) =>
  apiFetch<CancelMyBookingResponse>(`/api/me/bookings/${bookingId}/cancel`, { method: "POST" });

/** Hoàn tác huỷ của khách: body chỉ có `eventId` (ux-power 2.4). */
export const undoMyCancel = ({ bookingId, eventId }: UndoCancelVariables<MyBooking>) =>
  apiFetch<MyBookingResponse>(`/api/me/bookings/${bookingId}/cancel/undo`, {
    method: "POST",
    json: { eventId },
  });

/**
 * Huỷ một đơn có lớp phủ lạc quan (khoá ["booking-status","cancel"]): thẻ rời tab "Sắp tới", tổng số
 * giảm ngay; lỗi → thẻ về chỗ cũ. Thành công → `applyCancelled` ghi cache ĐỒNG BỘ (trong onSuccess,
 * trước khi mutation hết `pending`) rồi mới tải lại nền, nên lúc lớp phủ biến mất dữ liệu đã đúng.
 */
export const useCancelBooking = () =>
  useStatusMutation({
    action: "cancel",
    mutationFn: cancelMyBooking,
    onApplied: (queryClient, { data }) => applyCancelled(queryClient, data),
  });

/**
 * Hoàn tác huỷ của khách (≤ 30 giây): thẻ về tab "Sắp tới" NGAY lúc bấm nhờ `variables.snapshot` (thẻ
 * trước khi huỷ; lớp phủ chèn lại, tổng cộng lại). Lỗi 404 / 409 / 422 tải lại danh sách.
 */
export const useUndoCancel = () =>
  useStatusMutation<MyBookingResponse, UndoCancelVariables<MyBooking>>({
    action: "cancel-undo",
    mutationFn: undoMyCancel,
    onApplied: (queryClient, { data }) => applyCancelled(queryClient, data),
    onFailed: (queryClient, error) => {
      if (isStaleUndoError(error))
        void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
    },
  });

// --- Chuỗi định kỳ (design recurring-booking 4.3, 4.5) ------------------------------------------

export const myRecurringKey = (id: number) => [...MY_BOOKINGS_KEY, "recurring", id] as const;

export type MyRecurringResponse = { data: RecurringView; meta: { serverTime: string } };

/** Một chuỗi của mình + mọi buổi: chỉ tải khi hộp "Huỷ cả chuỗi" mở, luôn lấy mới. */
export function useMyRecurring(id: number | null, enabled: boolean) {
  return useQuery({
    queryKey: myRecurringKey(id ?? 0),
    queryFn: ({ signal }) =>
      apiFetch<MyRecurringResponse>(`/api/me/recurring-bookings/${id}`, {
        signal,
        cache: "no-store",
      }),
    enabled: enabled && id !== null,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export type CancelRecurringResponse = {
  data: RecurringView;
  meta: { serverTime: string; cancelledCount: number };
};

export const cancelMyRecurring = (id: number): Promise<CancelRecurringResponse> =>
  apiFetch<CancelRecurringResponse>(`/api/me/recurring-bookings/${id}/cancel`, { method: "POST" });

/** Sau khi huỷ chuỗi: tải lại cả 3 tab và lưới mọi ngày của cụm (nhiều buổi, nhiều ngày). */
export const applySeriesCancelled = (queryClient: QueryClient, slug: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY }),
    queryClient.invalidateQueries({ queryKey: venueAvailabilityKey(slug) }),
  ]);

export function useCancelRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelMyRecurring,
    onSuccess: ({ data }) => {
      void applySeriesCancelled(queryClient, data.venue.slug);
    },
  });
}

"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { availabilityKey } from "@/features/browse/api";
import { vnDateOf } from "@/features/browse/dates";
import { apiFetch } from "@/lib/api";
import type { MyBooking, MyBookingTab, MyBookingsResponse } from "./types";

// Dữ liệu của /account/bookings (design my-account 4.1).
// Query key KHÔNG bắt đầu bằng "me": startSession (features/auth/hooks.ts) giữ lại các query có
// queryKey[0] === "me" khi người khác đăng nhập trên cùng trình duyệt; key "my-bookings" bị xoá nên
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
 * Sau khi huỷ: thẻ đổi thành "Đã huỷ" ngay trong cache, rồi tải lại cả 3 tab và lưới giờ trống của
 * đúng ngày VN của giờ bắt đầu (trang cụm sân, trang đặt sân thấy ô trống, BR-08).
 */
export function applyCancelled(queryClient: QueryClient, booking: MyBooking) {
  queryClient.setQueriesData<MyBookingsResponse>({ queryKey: MY_BOOKINGS_KEY }, (old) =>
    old ? { ...old, data: old.data.map((item) => (item.id === booking.id ? booking : item)) } : old,
  );
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY }),
    queryClient.invalidateQueries({
      queryKey: availabilityKey(booking.venue.slug, vnDateOf(booking.startAt)),
    }),
  ]);
}

export async function cancelMyBooking(id: number): Promise<MyBooking> {
  const body = await apiFetch<{ data: MyBooking }>(`/api/me/bookings/${id}/cancel`, {
    method: "POST",
  });
  return body.data;
}

export function useCancelBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelMyBooking,
    onSuccess: (booking) => {
      void applyCancelled(queryClient, booking);
    },
  });
}

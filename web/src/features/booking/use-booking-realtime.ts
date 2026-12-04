"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useSlotsRealtime } from "@/features/browse/use-slots-realtime";
import { bookingContextKey, quotePrefixKey } from "./api";
import { useRecurringPreviewRefresh } from "./use-recurring-preview-refresh";

// Real-time của trang /booking/new (design realtime-slots 4.2, 4.3): làm mới ngầm lưới của ngày đang
// chọn, tải lại xem trước chuỗi, và khi cấu hình cụm đổi thì tải lại báo giá + sân con. Chỉ để hiển thị:
// đặt sân vẫn do transaction ở máy chủ quyết định (409). Tách khỏi BookingForm cho dễ đọc.

type Args = {
  slug: string;
  /** Sân dùng để mở ngữ cảnh đặt sân (khoá `bookingContextKey`). */
  contextCourtId: number;
  date: string;
  /** Lưới của ngày đang chọn đã có dữ liệu. */
  gridReady: boolean;
  /** Đã sang màn thành công: đóng luồng. */
  done: boolean;
  isRecurring: boolean;
  /** Ngày VN của các buổi trong xem trước chuỗi. */
  sessionDates: readonly string[];
};

export function useBookingRealtime({
  slug,
  contextCourtId,
  date,
  gridReady,
  done,
  isRecurring,
  sessionDates,
}: Args) {
  const queryClient = useQueryClient();
  const previewRefresh = useRecurringPreviewRefresh({ active: isRecurring && !done, sessionDates });

  return useSlotsRealtime({
    slug,
    date,
    loaded: gridReady,
    enabled: !done,
    onSlots: (message) => {
      previewRefresh.onSlots(message);
      if (message.scope === "venue") {
        // Giá, sân con, giờ mở cửa đổi: báo giá đang giữ và danh sách sân con có thể đã cũ
        void queryClient.invalidateQueries({ queryKey: quotePrefixKey });
        void queryClient.invalidateQueries({ queryKey: bookingContextKey(contextCourtId) });
      }
    },
    onReady: previewRefresh.onReady,
  });
}

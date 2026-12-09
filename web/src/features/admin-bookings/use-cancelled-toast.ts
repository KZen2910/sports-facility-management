"use client";

import { useCallback } from "react";
import { showUndoToast } from "@/components/feedback/undo-toast";
import { cancelUndoneText, cancelledText } from "@/features/booking-status/texts";
import { useUndoErrorHandler } from "@/features/booking-status/use-undo-error";
import { toast } from "@/lib/toast";
import { useUndoCancel } from "./api";
import type { BookingStatus, CancelBookingResponse } from "./types";

/**
 * Toast "Đã huỷ đơn #000123" kèm nút "Hoàn tác" (AC-03.1, AC-03.2). Hoàn tác thành công → "Đã hoàn tác
 * huỷ đơn …" (không có nút mới); lỗi → câu theo mã (409 → "Không hoàn tác được: khung giờ này vừa có
 * người đặt"). `restoreStatus` = trạng thái của đơn TRƯỚC khi huỷ, để lớp phủ lạc quan hiện đúng.
 */
export function useCancelledToast() {
  const { mutateAsync } = useUndoCancel();
  const handleError = useUndoErrorHandler();
  return useCallback(
    (response: CancelBookingResponse, restoreStatus: BookingStatus) => {
      const { data, meta } = response;
      showUndoToast({
        message: cancelledText(data.id),
        undoUntil: data.undo.undoUntil,
        serverTime: meta.serverTime,
        bookingId: data.id,
        onUndo: async () => {
          try {
            await mutateAsync({
              bookingId: data.id,
              eventId: data.undo.eventId,
              restoreStatus,
            });
            toast.success(cancelUndoneText(data.id));
          } catch (error) {
            handleError(error);
          }
        },
      });
    },
    [mutateAsync, handleError],
  );
}

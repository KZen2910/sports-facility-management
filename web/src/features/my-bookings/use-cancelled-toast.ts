"use client";

import { useCallback } from "react";
import { showUndoToast } from "@/components/feedback/undo-toast";
import { cancelUndoneText, cancelledText } from "@/features/booking-status/texts";
import { useUndoErrorHandler } from "@/features/booking-status/use-undo-error";
import { toast } from "@/lib/toast";
import { useUndoCancel, type CancelMyBookingResponse } from "./api";
import type { MyBooking } from "./types";

/**
 * Toast "Đã huỷ đơn #000123" kèm nút "Hoàn tác" cho khách (AC-05.1, AC-05.2). `before` = thẻ TRƯỚC khi
 * huỷ: cho biết trạng thái cần khôi phục và là ảnh chụp để lớp phủ chèn lại thẻ ngay khi bấm Hoàn tác. Hoàn tác lỗi hạn mức
 * (BOOKING_LIMIT_REACHED, RECURRING_*) hay 409 / 422 → câu tiếng Việt theo mã, thẻ vẫn ở "Đã huỷ".
 */
export function useCancelledToast() {
  const { mutateAsync } = useUndoCancel();
  const handleError = useUndoErrorHandler();
  return useCallback(
    (response: CancelMyBookingResponse, before: MyBooking) => {
      const { data, meta } = response;
      showUndoToast({
        message: cancelledText(data.id),
        undoUntil: data.undo.undoUntil,
        serverTime: meta.serverTime,
        onUndo: async () => {
          try {
            await mutateAsync({
              bookingId: data.id,
              eventId: data.undo.eventId,
              restoreStatus: before.status,
              snapshot: before,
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

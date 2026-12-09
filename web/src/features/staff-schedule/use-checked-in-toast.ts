"use client";

import { useCallback } from "react";
import { showUndoToast } from "@/components/feedback/undo-toast";
import { checkInUndoneText, checkedInText } from "@/features/booking-status/texts";
import { useUndoErrorHandler } from "@/features/booking-status/use-undo-error";
import { toast } from "@/lib/toast";
import { useUndoCheckIn } from "./api";
import type { CheckInResponse, StaffBooking } from "./types";

/**
 * Toast "Đã check-in đơn #000123 – Nguyễn Văn An" kèm nút "Hoàn tác" (AC-04.1, AC-04.2), dùng chung
 * cho hộp check-in của /staff và thẻ kết quả của /staff/scan. `onUndone` chạy sau khi hoàn tác thành
 * công (trang quét mã đưa thẻ về "Đã xác nhận"). Hoàn tác thành công không có nút mới.
 */
export function useCheckedInToast(slug?: string) {
  const { mutateAsync } = useUndoCheckIn(slug);
  const handleError = useUndoErrorHandler();
  return useCallback(
    (response: CheckInResponse, onUndone?: (booking: StaffBooking) => void) => {
      const { data, meta } = response;
      showUndoToast({
        message: checkedInText(data.id, data.customer.name),
        undoUntil: data.undo.undoUntil,
        serverTime: meta.serverTime,
        bookingId: data.id,
        onUndo: async () => {
          try {
            const undone = await mutateAsync({ bookingId: data.id, eventId: data.undo.eventId });
            toast.success(checkInUndoneText(data.id));
            onUndone?.(undone.data);
          } catch (error) {
            handleError(error);
          }
        },
      });
    },
    [mutateAsync, handleError],
  );
}

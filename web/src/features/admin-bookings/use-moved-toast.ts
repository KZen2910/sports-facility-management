"use client";

import { useCallback } from "react";
import { showUndoToast } from "@/components/feedback/undo-toast";
import { toast } from "@/lib/toast";
import { useUndoMove } from "./api";
import { moveErrorMessage } from "./errors";
import { moveToastText, undoToastText } from "./move";
import type { MoveResponse } from "./types";

/**
 * Toast "Đã dời đơn …" kèm nút "Hoàn tác" (AC-01.2, AC-03.1), dùng chung cho kéo thả và hộp "Dời
 * đơn". Hoàn tác thành công → "Đã hoàn tác dời đơn …" (KHÔNG có nút "Hoàn tác" mới, AC-03.4); lỗi →
 * câu theo mã (409 → "Không hoàn tác được: khung giờ cũ vừa có người đặt"). Lịch tải lại do
 * `useUndoMove` (invalidate "admin-bookings").
 */
export function useMovedToast() {
  const { mutateAsync } = useUndoMove();
  return useCallback(
    (response: MoveResponse) => {
      const { booking, move } = response.data;
      showUndoToast({
        message: moveToastText({
          bookingId: booking.id,
          courtName: booking.court.name,
          startAt: booking.startAt,
          endAt: booking.endAt,
        }),
        undoUntil: move.undoUntil,
        serverTime: response.meta.serverTime,
        bookingId: booking.id,
        onUndo: async () => {
          try {
            await mutateAsync({ id: booking.id, moveId: move.id });
            toast.success(undoToastText(booking.id));
          } catch (error) {
            toast.error(moveErrorMessage(error, "undo"));
          }
        },
      });
    },
    [mutateAsync],
  );
}

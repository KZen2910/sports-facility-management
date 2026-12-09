"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { vnDateOf } from "@/features/browse/dates";
import { formatBookingCode, formatTimeRange, formatWeekdayDate } from "@/lib/format";
import { MY_BOOKINGS_KEY, useCancelBooking } from "../api";
import { cancelErrorOutcome } from "../errors";
import type { MyBooking } from "../types";
import { useAuthRedirect } from "../use-auth-redirect";
import { useCancelledToast } from "../use-cancelled-toast";

// Hộp xác nhận huỷ đơn (design my-account 4.1, chữ chốt Q-QA-04): tiêu đề "Huỷ đơn #123?", nội dung
// "Sân 1, CLB …, 18:00 – 19:00 Thứ Bảy 14/11/2026", nút "Huỷ đơn" (đỏ) và "Giữ lại" (Esc).
// Chống bấm 2 lần (AC-03.7): cờ useRef đặt ĐỒNG BỘ trước khi gọi mutate (isPending chỉ đổi sau một
// lần render) + ConfirmDialog khoá nút, không cho đóng khi đang gửi. Máy chủ vẫn chặn lần thứ hai
// (409 BOOKING_ALREADY_CANCELLED).

/** Nội dung câu xác nhận: sân, cụm, giờ, ngày (giờ Việt Nam). */
export const cancelSummary = (b: MyBooking): string =>
  `${b.court.name}, ${b.venue.name}, ${formatTimeRange(b.startAt, b.endAt)} ${formatWeekdayDate(
    vnDateOf(b.startAt),
  )}`;

type Props = {
  /** Đơn đang hỏi; giữ nguyên khi đóng để nội dung không biến mất trong lúc hộp mờ dần. */
  booking: MyBooking | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sau khi máy chủ trả lời và hộp đóng, focus về đây (nút "Huỷ đơn" có thể đã biến mất). */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Nút đã mở hộp: "Giữ lại" / Esc trả focus về đây. Hộp mở bằng state (không có AlertDialogTrigger)
   * nên Radix không tự biết nút nào để trả focus.
   */
  openerRef?: RefObject<HTMLElement | null>;
};

export function CancelBookingDialog({
  booking,
  open,
  onOpenChange,
  returnFocusRef,
  openerRef,
}: Props) {
  const queryClient = useQueryClient();
  const mutation = useCancelBooking();
  const showCancelled = useCancelledToast();
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);
  const focusAfterClose = useRef(false);

  // 401 → /login?next=<trang đang mở> (hộp giữ nguyên, trang sắp chuyển)
  useAuthRedirect(mutation.error);

  const pending = mutation.isPending;
  useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending]);

  const close = (afterResponse: boolean) => {
    focusAfterClose.current = afterResponse;
    setError(null);
    onOpenChange(false);
  };

  const confirm = () => {
    if (!booking || lockRef.current) return;
    lockRef.current = true;
    setError(null);
    // Trạng thái TRƯỚC khi huỷ: hoàn tác khôi phục đúng "Chờ xác nhận" / "Đã xác nhận"
    const restoreStatus = booking.status;
    mutation.mutate(
      { bookingId: booking.id },
      {
        onSuccess: (response) => {
          close(true);
          showCancelled(response, restoreStatus);
        },
        onError: (err) => {
          const outcome = cancelErrorOutcome(err);
          if (outcome.kind === "login") return; // useAuthRedirect chuyển trang
          if (outcome.kind === "inline") {
            setError(outcome.message);
            return;
          }
          close(true);
          toast.error(outcome.message);
          if (outcome.refetch) void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
        },
      },
    );
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close(false))}
      title={booking ? `Huỷ đơn ${formatBookingCode(booking.id)}?` : "Huỷ đơn?"}
      description={booking ? <p>{cancelSummary(booking)}</p> : null}
      confirmLabel={pending ? "Đang huỷ…" : "Huỷ đơn"}
      cancelLabel="Giữ lại"
      destructive
      pending={pending}
      onConfirm={confirm}
      onCloseAutoFocus={(event) => {
        const target = focusAfterClose.current ? returnFocusRef?.current : openerRef?.current;
        focusAfterClose.current = false;
        if (target?.isConnected) {
          event.preventDefault();
          target.focus();
        }
      }}
    >
      {error && <FormAlert message={error} />}
    </ConfirmDialog>
  );
}

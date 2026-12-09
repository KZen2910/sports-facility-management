"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { useSubmitGuard } from "@/features/booking/components/confirm-bar";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatBookingCode, formatVnd } from "@/lib/format";
import { STAFF_VENUES_KEY, staffScheduleKey, useCheckIn } from "../api";
import { checkInErrorOutcome } from "../errors";
import { useCheckedInToast } from "../use-checked-in-toast";
import type { StaffBooking } from "../types";

// Hộp xác nhận check-in (design 4.2, 4.4; AC-04.1, AC-04.4). "Check-in đơn #101 – Nguyễn Văn An,
// Sân 1, 18:00 – 19:30?" với "Check-in" / "Quay lại". Chống bấm 2 lần: useSubmitGuard (cờ useRef đặt
// ĐỒNG BỘ trước mutate) + ConfirmDialog khoá nút và không cho đóng khi đang gửi. Máy chủ vẫn chặn lần
// thứ hai (409 BOOKING_ALREADY_CHECKED_IN).

export const checkInQuestion = (booking: StaffBooking, courtName: string): string =>
  `Check-in đơn ${formatBookingCode(booking.id)} – ${booking.customer.name}, ${courtName}, ${booking.startTime} – ${booking.endTime}?`;

type Props = {
  booking: StaffBooking | null;
  courtName: string;
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Lỗi cần đóng luôn bảng chi tiết (đơn đã huỷ, không còn được phân công). */
  onCloseSheet: () => void;
  /** Đóng hộp xong focus về đây (nút "Check-in" trong bảng chi tiết, hoặc khung bảng). */
  returnFocus?: () => HTMLElement | null;
};

export function CheckInDialog({
  booking,
  courtName,
  slug,
  open,
  onOpenChange,
  onCloseSheet,
  returnFocus,
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutation = useCheckIn(slug);
  const showCheckedIn = useCheckedInToast(slug);
  const [error, setError] = useState<string | null>(null);

  // 401 → /login?next=<trang đang mở>
  useAuthRedirect(mutation.error);

  const pending = mutation.isPending;

  const close = () => {
    setError(null);
    onOpenChange(false);
  };

  const submit = useSubmitGuard<StaffBooking>(pending, (target) => {
    setError(null);
    mutation.mutate(
      { bookingId: target.id },
      {
        onSuccess: (response) => {
          close();
          showCheckedIn(response);
        },
        onError: (err) => {
          const outcome = checkInErrorOutcome(err);
          if (outcome.kind === "login") return; // useAuthRedirect chuyển trang
          if (outcome.kind === "forbidden") {
            close();
            router.refresh();
            return;
          }
          if (outcome.kind === "inline") {
            setError(outcome.message);
            return;
          }
          close();
          if (outcome.closeSheet) onCloseSheet();
          toast.error(outcome.message);
          if (outcome.refetch) {
            void queryClient.invalidateQueries({ queryKey: staffScheduleKey(slug) });
          }
          if (outcome.refetchVenues) {
            void queryClient.invalidateQueries({ queryKey: STAFF_VENUES_KEY });
          }
        },
      },
    );
    return true;
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={booking ? checkInQuestion(booking, courtName) : "Check-in?"}
      description={
        booking ? (
          <p>
            Khách đã tới nhận sân. Tổng tiền {formatVnd(booking.totalPrice)}, thanh toán tại sân.
          </p>
        ) : null
      }
      confirmLabel={pending ? "Đang check-in…" : "Check-in"}
      cancelLabel="Quay lại"
      pending={pending}
      onConfirm={() => {
        if (booking) submit(booking);
      }}
      onCloseAutoFocus={(event) => {
        const target = returnFocus?.();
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

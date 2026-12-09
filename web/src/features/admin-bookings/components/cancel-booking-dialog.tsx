"use client";

import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatBookingCode, formatWeekdayDate } from "@/lib/format";
import { useCancelBooking } from "../api";
import { useCancelledToast } from "../use-cancelled-toast";
import type { AdminBookingDetail } from "../types";
import { CancelReasonDialog } from "./cancel-reason-dialog";

// Huỷ hộ một đơn (design 4.3, US-03): "Huỷ đơn #123 của Nguyễn Văn An?", sân + giờ, ô lý do.
// Thành công → toast "Đã huỷ đơn #000123" kèm "Hoàn tác" (15 giây); danh sách, chi tiết, lịch đã đổi
// ngay từ lúc bấm (lớp phủ lạc quan, booking-status) và tải lại ở api.ts.

type Props = {
  booking: AdminBookingDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

export const bookingSummary = (b: AdminBookingDetail): string =>
  `${b.venue.name} – ${b.court.name}, ${b.startTime} – ${b.endTime} ${formatWeekdayDate(b.date)}`;

export function CancelBookingDialog({ booking, open, onOpenChange, onCloseAutoFocus }: Props) {
  const mutation = useCancelBooking();
  const showCancelled = useCancelledToast();
  useAuthRedirect(mutation.error);
  return (
    <CancelReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        booking
          ? `Huỷ đơn ${formatBookingCode(booking.id)} của ${booking.customer.name}?`
          : "Huỷ đơn?"
      }
      description={booking ? <p>{bookingSummary(booking)}</p> : null}
      target="booking"
      pending={mutation.isPending}
      onCloseAutoFocus={onCloseAutoFocus}
      submit={(reason, { onSuccess, onError }) => {
        if (!booking) return;
        // Trạng thái TRƯỚC khi huỷ (chụp lúc bấm): hoàn tác khôi phục đúng "Chờ xác nhận" / "Đã xác nhận"
        const restoreStatus = booking.status;
        mutation.mutate(
          { bookingId: booking.id, reason },
          {
            onSuccess: (response) => {
              onSuccess();
              showCancelled(response, restoreStatus);
            },
            onError,
          },
        );
      }}
    />
  );
}

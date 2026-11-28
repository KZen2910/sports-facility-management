"use client";

import { toast } from "@/lib/toast";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatBookingCode, formatWeekdayDate } from "@/lib/format";
import { useCancelBooking } from "../api";
import type { AdminBookingDetail } from "../types";
import { CancelReasonDialog } from "./cancel-reason-dialog";

// Huỷ hộ một đơn (design 4.3, US-03): "Huỷ đơn #123 của Nguyễn Văn An?", sân + giờ, ô lý do.
// Thành công → toast "Đã huỷ đơn #123"; danh sách, chi tiết, lịch tải lại (api.ts).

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
        mutation.mutate(
          { id: booking.id, reason },
          {
            onSuccess: () => {
              onSuccess();
              toast.success(`Đã huỷ đơn ${formatBookingCode(booking.id)}`);
            },
            onError,
          },
        );
      }}
    />
  );
}

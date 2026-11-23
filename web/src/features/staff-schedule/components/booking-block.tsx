"use client";

import { Repeat } from "lucide-react";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { cn } from "@/lib/utils";
import { blockRows } from "../schedule";
import type { StaffBooking } from "../types";

// Khối đơn trên lưới (design 4.2, BR-13): <button> phủ các ô của đơn (grid-row tính từ startTime /
// endTime giờ VN), tên khách, giờ, nhãn trạng thái (chữ + icon), "Định kỳ k/n". Đơn ngắn nhất 60 phút
// = 96px ≥ 44px. Tên đọc được khớp bookingAriaLabel (sân, giờ, khách, trạng thái, định kỳ). Nhận focus (Tab) → tự cuộn vào khung nhìn cả dọc lẫn ngang (TL-11).

type Props = {
  booking: StaffBooking;
  courtName: string;
  gridStart: string;
  onOpen: (bookingId: number) => void;
};

export function BookingBlock({ booking, courtName, gridStart, onOpen }: Props) {
  const { row, span } = blockRows(booking, gridStart);
  const checkedIn = booking.status === "CHECKED_IN";
  return (
    <button
      type="button"
      data-booking-id={booking.id}
      style={{ gridRow: `${row} / span ${span}`, gridColumn: 1 }}
      onClick={() => onOpen(booking.id)}
      onFocus={(event) =>
        event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })
      }
      className={cn(
        "relative z-10 m-0.5 flex min-h-11 scroll-mt-16 scroll-ml-16 flex-col items-start gap-1 overflow-hidden rounded-md border px-2 py-1.5 text-left shadow-xs transition-colors",
        "focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none",
        checkedIn
          ? "border-sky-300 bg-sky-50 hover:bg-sky-100"
          : booking.status === "PENDING"
            ? "border-amber-300 bg-amber-50/60 hover:bg-amber-50"
            : "border-emerald-300 bg-white hover:bg-emerald-50",
      )}
    >
      {/* Tên đọc được = nội dung theo thứ tự DOM (không dùng aria-label để tên chứa đúng chữ đang
          hiện, WCAG 2.5.3): "Sân 1, 18:00 – 19:30, Nguyễn Văn An, Đã xác nhận, định kỳ buổi 3 trên 8" */}
      <span className="sr-only">{courtName}, </span>
      <span className="text-xs font-medium text-foreground/80 tabular-nums">
        {booking.startTime} – {booking.endTime}
      </span>
      <span className="sr-only">, </span>
      <span className="line-clamp-2 text-sm leading-tight font-semibold text-foreground">
        {booking.customer.name}
      </span>
      <span className="sr-only">, </span>
      <BookingStatusBadge status={booking.status} />
      {booking.recurring && (
        <>
          <span className="sr-only">
            , định kỳ buổi {booking.recurring.index} trên {booking.recurring.weeks}
          </span>
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-1 text-xs font-medium text-foreground/80"
          >
            <Repeat className="size-3.5" aria-hidden="true" />
            Định kỳ {booking.recurring.index}/{booking.recurring.weeks}
          </span>
        </>
      )}
    </button>
  );
}

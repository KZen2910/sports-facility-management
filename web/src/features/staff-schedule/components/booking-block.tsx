"use client";

import { Repeat } from "lucide-react";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { cn } from "@/lib/utils";
import { blockRows, checkInState } from "../schedule";
import type { StaffBooking } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Khối đơn trên lưới (design 4.2, BR-13): <button> phủ các ô của đơn (grid-row tính từ startTime /
// endTime giờ VN), tên khách, giờ, nhãn trạng thái (chữ + icon), "Định kỳ k/n". Đơn ngắn nhất 60 phút
// = 96px ≥ 44px. Tên đọc được khớp bookingAriaLabel (sân, giờ, khách, trạng thái, định kỳ). Nhận focus (Tab) → tự cuộn vào khung nhìn cả dọc lẫn ngang (TL-11).

type Props = {
  booking: StaffBooking;
  courtName: string;
  gridStart: string;
  /** Giờ máy chủ (ms): trong cửa sổ check-in thì khối có dấu "Đến giờ check-in" (wave5 4.2). */
  serverNow?: number | null;
  onOpen: (bookingId: number) => void;
  /** Nhãn phụ (vd "Đã dời" ở lịch tổng của admin); /staff không truyền nên không đổi giao diện. */
  extraLabel?: string | null;
};

export function BookingBlock({
  booking,
  courtName,
  gridStart,
  serverNow = null,
  onOpen,
  extraLabel = null,
}: Props) {
  const { row, span } = blockRows(booking, gridStart);
  const checkedIn = booking.status === "CHECKED_IN";
  const checkInOpen = serverNow !== null && checkInState(booking, serverNow) === "OPEN";
  return (
    <button
      type="button"
      {...tourAttr("staff-booking-block")}
      data-booking-id={booking.id}
      style={{ gridRow: `${row} / span ${span}`, gridColumn: 1 }}
      onClick={() => onOpen(booking.id)}
      onFocus={(event) =>
        event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })
      }
      className={cn(
        "relative z-10 m-0.5 flex min-h-11 scroll-mt-16 scroll-ml-16 flex-col items-start gap-1 overflow-hidden rounded-md border px-2 py-1.5 text-left shadow-xs transition-colors",
        "focus-ring",
        checkedIn
          ? "border-sky-300 bg-sky-50 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950 dark:hover:bg-sky-900"
          : booking.status === "PENDING"
            ? "border-amber-300 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60 dark:hover:bg-amber-950"
            : "border-primary/40 bg-card hover:bg-accent",
      )}
    >
      {/* Tên đọc được = nội dung theo thứ tự DOM (không dùng aria-label để tên chứa đúng chữ đang
          hiện, WCAG 2.5.3): "Sân 1, 18:00 – 19:30, Nguyễn Văn An, Đã xác nhận, định kỳ buổi 3 trên 8" */}
      {checkInOpen && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-flag ring-2 ring-white"
        />
      )}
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
      {extraLabel && (
        <>
          <span className="sr-only">, </span>
          <span
            data-testid="booking-extra-label"
            className="rounded-full border border-zinc-400 px-1.5 text-[11px] font-medium text-zinc-800 dark:border-zinc-500 dark:text-zinc-100"
          >
            {extraLabel}
          </span>
        </>
      )}
      {checkInOpen && (
        <>
          <span className="sr-only">, </span>
          <span
            data-testid="check-in-ready"
            className="inline-flex items-center gap-1 text-xs font-semibold text-turf-strong"
          >
            <span aria-hidden="true" className="size-2 rounded-full bg-flag" />
            Đến giờ check-in
          </span>
        </>
      )}
    </button>
  );
}

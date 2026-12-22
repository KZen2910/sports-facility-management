"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnDateOf } from "@/features/browse/dates";
import {
  formatBookingCode,
  formatDuration,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
} from "@/lib/format";
import { bookingIcsEvent } from "../calendar-events";
import type { Booking, BookingStatus } from "../types";
import { confettiKey } from "@/lib/seasonal-theme";
import { SuccessActions } from "./success-actions";
import { useSeasonCelebration } from "./use-season-celebration";
import { TetLiXi } from "./tet-li-xi";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Khối kết quả sau 201 (hoặc 409 ALREADY_BOOKED, tiêu đề "Bạn đã đặt khung giờ này rồi") – design
// booking 4.5, Figma dat-san/thanh-cong. Dữ liệu lấy từ máy chủ. Focus chuyển vào tiêu đề.
// Tải lại trang → về form (chưa có API xem một đơn, TL-10).

const STATUS_LABEL: Record<BookingStatus, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã check-in",
  CANCELLED: "Đã huỷ",
};

type Props = { booking: Booking; already: boolean; onBookMore: () => void };

export function BookingSuccess({ booking, already, onBookMore }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [booking.id]);

  // Confetti Noel (chỉ mức Cả trang + hiệu ứng, một lần mỗi đơn mới trong tab)
  const { confetti, play } = useSeasonCelebration(confettiKey("booking", booking.id), already);

  const minutes = Math.round(
    (new Date(booking.endAt).getTime() - new Date(booking.startAt).getTime()) / 60_000,
  );
  const rows: Array<[string, React.ReactNode]> = [
    ["Cụm sân", booking.venue.name],
    ["Sân", `${booking.court.name} · ${booking.court.sport.name}`],
    ["Ngày", formatWeekdayDate(vnDateOf(booking.startAt))],
    ["Giờ", `${formatTimeRange(booking.startAt, booking.endAt)} (${formatDuration(minutes)})`],
  ];

  return (
    <section
      aria-labelledby="booking-result-title"
      data-season-slot="success-card"
      data-gift-play={play ? "" : undefined}
      className="relative flex w-full flex-col items-center gap-6 rounded-xl border bg-background p-4 lg:max-w-[560px] lg:p-6"
    >
      {confetti}
      {/* Hộp quà + nắp của chủ đề Noel (phần tử rỗng; CSS vẽ, ngoài mùa ẩn) */}
      <span aria-hidden="true" data-season-part="noel" data-season-deco="gift-box" />
      <span aria-hidden="true" data-season-part="noel" data-season-deco="gift-lid" />
      <div data-tet-on-red="" className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-accent">
          <CircleCheck className="size-8 text-primary" aria-hidden="true" />
        </span>
        <h2
          id="booking-result-title"
          {...tourAttr("booking-success")}
          ref={headingRef}
          tabIndex={-1}
          className="mt-2 text-xl leading-7 font-semibold focus-visible:outline-none"
        >
          {already ? "Bạn đã đặt khung giờ này rồi" : "Đặt sân thành công"}
        </h2>
        <p className="text-sm text-muted-foreground">
          Mã đơn{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {formatBookingCode(booking.id)}
          </span>
        </p>
      </div>

      {/* BUG-02: nhãn dt dùng text-foreground/75 (≈ 6:1 trên bg-muted), không dùng muted-foreground (4.34:1) */}
      <TetLiXi already={already} storageKey={confettiKey("booking", booking.id)}>
        <dl
          data-season-slot="gift-ticket"
          className="flex w-full flex-col rounded-lg bg-muted px-4 py-1 text-sm"
        >
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-foreground/75">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-foreground/75">Tổng</dt>
            <dd className="text-lg font-bold">{formatVnd(booking.totalPrice)}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-foreground/75">Trạng thái</dt>
            <dd className="flex items-center gap-1 rounded-md border border-primary bg-background px-2 py-0.5 text-xs font-medium text-turf-strong">
              <CircleCheck className="size-3.5" aria-hidden="true" />
              {STATUS_LABEL[booking.status] ?? booking.status}
            </dd>
          </div>
        </dl>
      </TetLiXi>

      <SuccessActions
        events={[bookingIcsEvent(booking)]}
        filename={`dat-san-${formatBookingCode(booking.id).slice(1)}`}
        address={booking.venue.address}
      />

      {/* BUG-01: flex-1 chỉ ở hàng ngang; trong cột dọc flex-basis 0% ghi đè h-11 (nút còn 22px) */}
      <div data-tet-narrow="" className="flex w-full flex-col gap-3 lg:flex-row">
        <Button asChild className="h-11 shrink-0 lg:flex-1">
          <Link href="/account/bookings">Xem đơn của tôi</Link>
        </Button>
        <Button variant="outline" className="h-11 shrink-0 lg:flex-1" onClick={onBookMore}>
          Đặt thêm sân
        </Button>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnToday } from "@/features/browse/dates";
import { formatDuration, formatTimeRange, formatVnd, formatWeekdayDate } from "@/lib/format";
import type { Booking, BookingStatus } from "../types";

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

  const minutes = Math.round(
    (new Date(booking.endAt).getTime() - new Date(booking.startAt).getTime()) / 60_000,
  );
  const rows: Array<[string, React.ReactNode]> = [
    ["Cụm sân", booking.venue.name],
    ["Sân", `${booking.court.name} · ${booking.court.sport.name}`],
    ["Ngày", formatWeekdayDate(vnToday(new Date(booking.startAt)))],
    ["Giờ", `${formatTimeRange(booking.startAt, booking.endAt)} (${formatDuration(minutes)})`],
  ];

  return (
    <section
      aria-labelledby="booking-result-title"
      className="flex w-full flex-col items-center gap-6 rounded-xl border bg-background p-4 lg:max-w-[560px] lg:p-6"
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-emerald-50">
          <CircleCheck className="size-8 text-emerald-700" aria-hidden="true" />
        </span>
        <h2
          id="booking-result-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-2 text-xl leading-7 font-semibold focus-visible:outline-none"
        >
          {already ? "Bạn đã đặt khung giờ này rồi" : "Đặt sân thành công"}
        </h2>
        <p className="text-sm text-muted-foreground">Mã đơn #{booking.id}</p>
      </div>

      <dl className="flex w-full flex-col rounded-lg bg-muted px-4 py-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-muted-foreground">Tổng</dt>
          <dd className="text-lg font-bold">{formatVnd(booking.totalPrice)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-muted-foreground">Trạng thái</dt>
          <dd className="flex items-center gap-1 rounded-md border border-emerald-700 bg-background px-2 py-0.5 text-xs font-medium text-emerald-800">
            <CircleCheck className="size-3.5" aria-hidden="true" />
            {STATUS_LABEL[booking.status] ?? booking.status}
          </dd>
        </div>
      </dl>

      <div className="flex w-full flex-col gap-3 lg:flex-row">
        <Button asChild className="h-11 flex-1">
          <Link href="/account/bookings">Xem đơn của tôi</Link>
        </Button>
        <Button variant="outline" className="h-11 flex-1" onClick={onBookMore}>
          Đặt thêm sân
        </Button>
      </div>
    </section>
  );
}

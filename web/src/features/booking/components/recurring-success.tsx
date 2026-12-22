"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnDateOf } from "@/features/browse/dates";
import { formatBookingCode, formatRecurrence, formatVnd, formatWeekdayDate } from "@/lib/format";
import { recurringIcsEvents } from "../calendar-events";
import type { RecurringView } from "../types";
import { confettiKey } from "@/lib/seasonal-theme";
import { SuccessActions } from "./success-actions";
import { useSeasonCelebration } from "./use-season-celebration";
import { TetLiXi } from "./tet-li-xi";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Kết quả sau 201 hoặc 409 ALREADY_BOOKED (design recurring-booking 4.2, cùng kiểu khối thành công
// của đặt một lần). Dữ liệu lấy từ máy chủ. Focus chuyển vào tiêu đề.

type Props = { recurring: RecurringView; already: boolean; onBookMore: () => void };

export function RecurringSuccess({ recurring, already, onBookMore }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [recurring.id]);

  // Confetti Noel: một lần cho cả chuỗi (không phải mỗi buổi)
  const { confetti, play } = useSeasonCelebration(confettiKey("series", recurring.id), already);

  const rows: Array<[string, string]> = [
    ["Cụm sân", recurring.venue.name],
    ["Sân", `${recurring.court.name} · ${recurring.court.sport.name}`],
    ["Lịch", formatRecurrence(recurring.dayOfWeek, recurring.startTime, recurring.endTime)],
  ];

  return (
    <section
      aria-labelledby="recurring-result-title"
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
          id="recurring-result-title"
          {...tourAttr("booking-success")}
          ref={headingRef}
          tabIndex={-1}
          className="mt-2 text-xl leading-7 font-semibold focus-visible:outline-none"
        >
          {already ? "Bạn đã đặt chuỗi này rồi" : "Đặt chuỗi định kỳ thành công"}
        </h2>
        <p className="text-sm text-muted-foreground">Chuỗi #{recurring.id}</p>
      </div>

      <TetLiXi already={already} storageKey={confettiKey("series", recurring.id)}>
        <dl
          data-season-slot="gift-ticket"
          className="flex w-full flex-col rounded-lg bg-muted px-4 py-1 text-sm"
        >
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-foreground/75">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-foreground/75">Tổng</dt>
            <dd className="text-lg font-bold">{formatVnd(recurring.totalPrice)}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-foreground/75">Thanh toán</dt>
            <dd className="text-right font-medium">Thanh toán tại sân</dd>
          </div>
        </dl>
      </TetLiXi>

      <div data-tet-on-red="" data-tet-narrow="" className="flex w-full flex-col gap-2">
        <h3 className="text-sm font-semibold">Các buổi đã đặt</h3>
        <ol className="flex flex-col gap-1 text-sm">
          {recurring.sessions.map((session) => (
            <li key={session.id}>
              Buổi {session.index} · {formatWeekdayDate(vnDateOf(session.startAt))} ·{" "}
              {formatBookingCode(session.id)}
              {session.status === "CANCELLED" && " · Đã huỷ"}
            </li>
          ))}
        </ol>
      </div>

      <SuccessActions
        events={recurringIcsEvents(recurring)}
        filename={`dat-san-dinh-ky-${recurring.id}`}
        address={recurring.venue.address}
      />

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

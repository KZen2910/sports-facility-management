"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  SLOT_HEIGHT_PX,
  SLOT_MINUTES,
  buildSlots,
  initialScrollTarget,
  isOutsideOpening,
  nowOffsetMinutes,
} from "../schedule";
import type { StaffBooking, StaffSchedule } from "../types";
import { BookingBlock } from "./booking-block";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Lưới sân × giờ (design 4.2, TL-11). Hàng = ô 30 phút từ gridStart tới gridEnd, cột = sân con.
// Khung cuộn riêng (cả hai chiều): cột giờ dính trái, hàng tên sân dính trên; 375px thấy ~2 sân, cuộn
// ngang xem tiếp; ≥ 1024px các cột giãn đều. Mỗi cột là <section> có <h2> tên sân; chỉ khối đơn là
// phần tử bấm được (ô trống là nền kẻ), Tab đi theo sân → giờ. Vạch giờ hiện tại theo giờ máy chủ.

const HEADER_HEIGHT_PX = 56;

type Props = {
  schedule: StaffSchedule;
  /** Giờ máy chủ (ms) – vạch giờ hiện tại và chỗ cuộn lần đầu. */
  serverNow: number | null;
  /** Nhãn phụ cho từng khối đơn (lịch tổng admin: "Đã dời"); bỏ qua thì không có. */
  extraLabel?: (booking: StaffBooking) => string | null;
  onOpen: (bookingId: number) => void;
};

export function ScheduleGrid({ schedule, serverNow, onOpen, extraLabel }: Props) {
  const { gridStart, gridEnd, venue, courts, date } = schedule;
  const slots = buildSlots(gridStart, gridEnd);
  const outside = slots.map((slot) => isOutsideOpening(slot, venue.openTime, venue.closeTime));
  const hasOutside = outside.some(Boolean);
  const nowOffset = nowOffsetMinutes(gridStart, gridEnd, serverNow);

  // Tải lần đầu của mỗi (cụm, ngày): cuộn dọc TRONG khung lưới tới giờ hiện tại / ô đầu / ô cuối
  // (Q-QA-03). Qua nửa đêm (ngày đổi) cuộn lại về giờ hiện tại (Q-QA-04).
  const scrollerRef = useRef<HTMLDivElement>(null);
  const scrolledKey = useRef<string | null>(null);
  const scrollKey = `${venue.slug}|${date}`;
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || serverNow === null || scrolledKey.current === scrollKey) return;
    scrolledKey.current = scrollKey;
    const target = initialScrollTarget(gridStart, gridEnd, serverNow);
    scroller.dataset.autoScroll = typeof target === "string" ? target : String(target.minutes);
    if (target === "start") scroller.scrollTop = 0;
    else if (target === "end") scroller.scrollTop = scroller.scrollHeight;
    else {
      // Giờ hiện tại cách mép trên khoảng 1 giờ để thấy cả đơn vừa bắt đầu
      const y = (target.minutes / SLOT_MINUTES) * SLOT_HEIGHT_PX - 2 * SLOT_HEIGHT_PX;
      scroller.scrollTop = Math.max(0, y);
    }
  }, [scrollKey, serverNow, gridStart, gridEnd]);

  return (
    <div {...tourAttr("staff-schedule-grid")} className="flex flex-col gap-2">
      <div
        ref={scrollerRef}
        data-testid="schedule-scroller"
        className="max-h-[max(22rem,calc(100dvh-16rem))] overflow-auto overscroll-contain rounded-lg border bg-background"
      >
        <div className="relative flex min-w-max lg:min-w-full">
          {/* Cột giờ: chỉ để nhìn; giờ của mỗi đơn có trong aria-label của khối */}
          <div
            aria-hidden="true"
            className="sticky left-0 z-20 w-14 shrink-0 border-r bg-background"
          >
            <div
              className="sticky top-0 z-30 border-b bg-background"
              style={{ height: HEADER_HEIGHT_PX }}
            />
            {slots.map((slot, index) => (
              <div
                key={slot}
                data-slot-label={slot}
                className={cn(
                  "border-b px-1.5 pt-0.5 text-right tabular-nums",
                  slot.endsWith(":00")
                    ? "text-xs font-semibold text-foreground"
                    : "text-[11px] text-muted-foreground",
                  outside[index] && "bg-muted",
                )}
                style={{ height: SLOT_HEIGHT_PX }}
              >
                {slot}
              </div>
            ))}
          </div>

          {courts.map((court) => {
            // section không đặt tên (aria-labelledby) để không thành landmark region mỗi cột; h2 đủ
            // cho điều hướng theo tiêu đề
            return (
              <section key={court.id} className="min-w-[136px] flex-1 border-r last:border-r-0">
                <div
                  className="sticky top-0 z-20 flex flex-col justify-center gap-0.5 border-b bg-background px-2"
                  style={{ height: HEADER_HEIGHT_PX }}
                >
                  <h2 className="truncate text-sm font-semibold">{court.name}</h2>
                  <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <span className="truncate">{court.sport.name}</span>
                    {!court.isActive && (
                      <span className="shrink-0 rounded-full border border-zinc-300 bg-zinc-100 px-1.5 text-[11px] font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100">
                        Ngừng hoạt động
                      </span>
                    )}
                  </p>
                </div>
                <div
                  className="grid grid-cols-1"
                  style={{ gridTemplateRows: `repeat(${slots.length}, ${SLOT_HEIGHT_PX}px)` }}
                >
                  {slots.map((slot, index) => (
                    <div
                      key={slot}
                      aria-hidden="true"
                      data-outside={outside[index] || undefined}
                      className={cn(
                        "border-b",
                        slot.endsWith(":30") && "border-dashed",
                        outside[index] &&
                          "bg-muted bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(0_0_0/0.04)_6px_12px)]",
                      )}
                      style={{ gridRow: index + 1, gridColumn: 1 }}
                    />
                  ))}
                  {court.bookings.map((booking) => (
                    <BookingBlock
                      key={booking.id}
                      booking={booking}
                      courtName={court.name}
                      gridStart={gridStart}
                      serverNow={serverNow}
                      onOpen={onOpen}
                      extraLabel={extraLabel?.(booking) ?? null}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          {nowOffset !== null && (
            <div
              aria-hidden="true"
              data-testid="now-line"
              data-minutes={nowOffset}
              className="pointer-events-none absolute right-0 left-14 z-[15] h-0.5 bg-red-600 dark:bg-red-400"
              style={{ top: HEADER_HEIGHT_PX + (nowOffset / SLOT_MINUTES) * SLOT_HEIGHT_PX }}
            >
              <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-red-600 dark:bg-red-400" />
            </div>
          )}
        </div>
      </div>
      {hasOutside && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true" className="inline-block size-3.5 rounded-sm border bg-muted" />
          Ngoài giờ mở cửa
        </p>
      )}
    </div>
  );
}

"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { formatBookingCode } from "@/lib/format";
import { cn } from "@/lib/utils";
import { findCustomerBookings, type CustomerHit } from "../customer-search";
import { checkInState } from "../schedule";
import type { StaffSchedule } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Ô tìm khách của /staff (design wave5 4.1, 4.2): lọc ngay trên lịch hôm nay đã tải, kết quả là danh
// sách đơn khớp phía trên lưới (giờ, sân, tên, trạng thái, nút Check-in nếu trong cửa sổ check-in).
// Bấm dòng mở chi tiết đơn như khối trên lưới. Esc hoặc nút ✕ xoá ô tìm.

type Props = {
  schedule: StaffSchedule;
  serverNow: number | null;
  onOpen: (bookingId: number) => void;
  onCheckIn: (bookingId: number) => void;
};

export function CustomerSearch({ schedule, serverNow, onOpen, onCheckIn }: Props) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const hits = searching ? findCustomerBookings(schedule, query) : [];

  const clear = () => setQuery("");
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && query !== "") {
      event.preventDefault();
      clear();
    }
  };

  return (
    <div
      {...tourAttr("staff-customer-search")}
      className="flex flex-col gap-3"
      role="search"
      aria-label="Tìm khách hôm nay"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId}>Tìm theo tên hoặc số điện thoại</Label>
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={inputId}
            type="text"
            inputMode="search"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            className="h-11 pr-11 pl-9 lg:h-9 lg:pr-10"
          />
          {query !== "" && (
            <button
              type="button"
              aria-label="Xoá ô tìm"
              onClick={clear}
              className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 lg:size-7"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {searching && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground/75" role="status" aria-live="polite">
            {hits.length === 0
              ? `Không có khách nào khớp "${query.trim()}" hôm nay`
              : `${hits.length} đơn khớp hôm nay`}
          </p>
          {hits.length > 0 && (
            <ul className="flex flex-col gap-2" data-testid="customer-hits">
              {hits.map((hit) => (
                <HitRow
                  key={hit.booking.id}
                  hit={hit}
                  serverNow={serverNow}
                  onOpen={onOpen}
                  onCheckIn={onCheckIn}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function HitRow({
  hit: { booking, courtName },
  serverNow,
  onOpen,
  onCheckIn,
}: {
  hit: CustomerHit;
  serverNow: number | null;
  onOpen: (bookingId: number) => void;
  onCheckIn: (bookingId: number) => void;
}) {
  const canCheckIn = serverNow !== null && checkInState(booking, serverNow) === "OPEN";
  return (
    <li className="flex flex-col gap-2 rounded-xl border bg-card p-2 shadow-xs sm:flex-row sm:items-center">
      <button
        type="button"
        data-booking-id={booking.id}
        onClick={() => onOpen(booking.id)}
        className={cn(
          "flex min-h-11 min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/50 focus-ring",
        )}
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-base font-semibold tabular-nums">
            {booking.startTime} – {booking.endTime}
          </span>
          <span className="text-sm text-foreground/80">{courtName}</span>
          <BookingStatusBadge status={booking.status} />
        </span>
        <span className="text-sm font-medium break-words">
          {booking.customer.name}
          <span className="sr-only">, đơn {formatBookingCode(booking.id)}</span>
        </span>
      </button>
      {canCheckIn && (
        <Button
          type="button"
          className="h-12 w-full text-base sm:w-auto sm:min-w-36"
          aria-label={`Check-in ${booking.customer.name}, ${courtName}, ${booking.startTime}`}
          onClick={() => onCheckIn(booking.id)}
        >
          Check-in
        </Button>
      )}
    </li>
  );
}

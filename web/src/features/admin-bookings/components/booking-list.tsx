"use client";

import { Repeat } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { displayPhone, formatBookingCode, formatVnd, formatWeekdayDate } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  DataTableFrame,
  CELL,
  ROW_ACTION,
  STICKY_HEAD,
} from "@/components/data-table/data-table-frame";
import { PlainHeader, SortHeader } from "@/components/data-table/sort-header";
import { cn } from "@/lib/utils";
import type { AdminBookingItem, AdminBookingSort } from "../types";

// Danh sách đơn (design 4.1, AC-01.1): < 1024px thẻ (cả thẻ là <button> mở chi tiết), ≥ 1024px
// bảng có <th scope>, mỗi dòng nút "Xem". Phần tử mở đơn mang data-booking-id để bảng chi tiết trả
// focus về đúng chỗ khi đóng (Q-QA-06). Không có email khách (TL-13).

type Props = {
  bookings: readonly AdminBookingItem[];
  wide: boolean;
  onOpen: (id: number) => void;
  /** Kiểu sắp đang dùng và hàm đổi (tiêu đề cột "Giờ chơi" ở bảng, wave5 2.2). */
  sort: AdminBookingSort;
  onSort: (sort: AdminBookingSort) => void;
};

// SĐT đã che trên bản demo (contactMasked, design 2.11 C-1) hiện nguyên văn, không định dạng lại.
const customerLine = ({ customer }: AdminBookingItem): string =>
  customer.phone
    ? `${customer.name} · ${displayPhone(customer.phone, customer.contactMasked)}`
    : customer.name;

const placeLine = (b: AdminBookingItem): string =>
  `${b.venue.name} – ${b.court.name} – ${b.sport.name}`;

function RecurringTag({ recurring }: { recurring: NonNullable<AdminBookingItem["recurring"]> }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-400 bg-background px-2 py-0.5 text-xs font-medium text-zinc-800 dark:border-zinc-500 dark:text-zinc-100">
      <Repeat className="size-3.5" aria-hidden="true" />
      Định kỳ {recurring.index}/{recurring.weeks}
    </span>
  );
}

export function BookingList({ bookings, wide, onOpen, sort, onSort }: Props) {
  if (wide) return <BookingTable bookings={bookings} onOpen={onOpen} sort={sort} onSort={onSort} />;
  return (
    <ul className="flex flex-col gap-3" data-testid="booking-cards">
      {bookings.map((b) => (
        <li key={b.id}>
          <button
            type="button"
            data-booking-id={b.id}
            onClick={() => onOpen(b.id)}
            className="flex w-full flex-col gap-2 rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:bg-muted/50 focus-ring"
          >
            <span className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">
                {formatBookingCode(b.id)} · {formatWeekdayDate(b.date, ", ")}
              </span>
              <BookingStatusBadge status={b.status} />
            </span>
            <span className="text-base font-semibold tabular-nums">
              {b.startTime} – {b.endTime}
            </span>
            <span className="text-sm text-foreground/80">{placeLine(b)}</span>
            <span className="text-sm text-foreground/80">{customerLine(b)}</span>
            <span className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="font-bold">{formatVnd(b.totalPrice)}</span>
              {b.recurring && <RecurringTag recurring={b.recurring} />}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function BookingTable({ bookings, onOpen, sort, onSort }: Omit<Props, "wide">) {
  const ascending = sort === "start_asc";
  return (
    <DataTableFrame>
      <table className="w-full text-sm">
        <caption className="sr-only">Danh sách đơn đặt sân</caption>
        <thead className={STICKY_HEAD}>
          <tr>
            <PlainHeader>Mã</PlainHeader>
            <SortHeader
              label="Giờ chơi"
              direction={ascending ? "ascending" : "descending"}
              actionLabel={ascending ? "sắp xếp muộn trước" : "sắp xếp sớm trước"}
              onSort={() => onSort(ascending ? "start_desc" : "start_asc")}
            />
            <PlainHeader>Sân</PlainHeader>
            <PlainHeader>Khách</PlainHeader>
            <PlainHeader>Tổng tiền</PlainHeader>
            <PlainHeader>Trạng thái</PlainHeader>
            <th scope="col" className={CELL}>
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id} className="border-t align-top hover:bg-muted/30">
              <th scope="row" className={cn(CELL, "font-medium whitespace-nowrap")}>
                {formatBookingCode(b.id)}
              </th>
              <td className={cn(CELL, "whitespace-nowrap")}>
                <span className="block">{formatWeekdayDate(b.date, ", ")}</span>
                <span className="block tabular-nums">
                  {b.startTime} – {b.endTime}
                </span>
              </td>
              <td className={CELL}>
                {placeLine(b)}
                {b.recurring && (
                  <span className="mt-1 block">
                    <RecurringTag recurring={b.recurring} />
                  </span>
                )}
              </td>
              <td className={CELL}>{customerLine(b)}</td>
              <td className={cn(CELL, "font-medium whitespace-nowrap")}>
                {formatVnd(b.totalPrice)}
              </td>
              <td className={cn(CELL, "whitespace-nowrap")}>
                <BookingStatusBadge status={b.status} />
              </td>
              <td className={cn(CELL, "text-right")}>
                <Button
                  type="button"
                  variant="outline"
                  data-booking-id={b.id}
                  className={cn(TOUCH_TARGET, ROW_ACTION)}
                  aria-label={`Xem đơn ${formatBookingCode(b.id)}`}
                  onClick={() => onOpen(b.id)}
                >
                  Xem
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableFrame>
  );
}

/** Đang tải: 5 thẻ (điện thoại) / 8 dòng bảng (máy tính). */
export function BookingListSkeleton({ wide }: { wide: boolean }) {
  return (
    <div role="status" data-testid="booking-list-skeleton" className="flex flex-col gap-3">
      <span className="sr-only">Đang tải danh sách đơn</span>
      {wide ? (
        <div className="overflow-hidden rounded-lg border">
          {Array.from({ length: 8 }, (_, i) => (
            <div
              key={i}
              data-testid="skeleton-row"
              className="flex gap-4 border-b px-3 py-3 last:border-b-0"
            >
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      ) : (
        Array.from({ length: 5 }, (_, i) => (
          <div
            key={i}
            data-testid="skeleton-card"
            className="flex flex-col gap-2 rounded-xl border p-4"
          >
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))
      )}
    </div>
  );
}

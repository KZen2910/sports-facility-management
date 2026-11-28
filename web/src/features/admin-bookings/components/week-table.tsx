"use client";

import { useMemo } from "react";
import { vnDateOf } from "@/features/browse/dates";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { cn } from "@/lib/utils";
import { dayColumnLabel } from "../calendar";
import type { AdminCalendar, BookingStatus } from "../types";

type CalendarBooking = AdminCalendar["courts"][number]["bookings"][number];

/** Đơn của mỗi sân theo ngày VN – nhóm một lần cho cả bảng (thay vì lọc lại ở từng ô 7 × số sân). */
function groupByCourtAndDay(
  courts: AdminCalendar["courts"],
): Map<number, Map<string, CalendarBooking[]>> {
  const result = new Map<number, Map<string, CalendarBooking[]>>();
  for (const court of courts) {
    const byDay = new Map<string, CalendarBooking[]>();
    for (const b of court.bookings) {
      const day = vnDateOf(b.startAt);
      const list = byDay.get(day);
      if (list) list.push(b);
      else byDay.set(day, [b]);
    }
    result.set(court.id, byDay);
  }
  return result;
}

const NO_BOOKINGS: readonly CalendarBooking[] = [];

// Bảng tuần của lịch tổng ≥ 1024px (design 4.2, AC-05.1): hàng = sân con (tên + môn, nhãn "Ngừng
// hoạt động"), cột = 7 ngày ("T2 23/11"); cột hôm nay tô nền + aria-current="date". Mỗi ô liệt kê
// khối <button> "18:00 – 19:30 · Nguyễn Văn An" + nhãn trạng thái chữ, theo giờ (API đã sắp). Hàng
// tiêu đề và cột sân dính khi cuộn. Khối mang data-booking-id để bảng chi tiết trả focus (Q-QA-06).

type Props = {
  calendar: AdminCalendar;
  today: string | null;
  onOpen: (bookingId: number) => void;
};

const BLOCK_CLASS: Record<BookingStatus, string> = {
  CHECKED_IN:
    "border-sky-300 bg-sky-50 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950 dark:hover:bg-sky-900",
  PENDING:
    "border-amber-300 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60 dark:hover:bg-amber-950",
  CONFIRMED: "border-primary/40 bg-card hover:bg-accent",
  CANCELLED:
    "border-zinc-300 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800",
};

export function WeekTable({ calendar, today, onOpen }: Props) {
  const { days, courts } = calendar;
  const grouped = useMemo(() => groupByCourtAndDay(courts), [courts]);
  return (
    <div
      data-testid="week-table"
      className="max-h-[calc(100dvh-14rem)] min-h-64 overflow-auto rounded-lg border bg-background"
    >
      <table className="w-full min-w-[960px] table-fixed border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Lịch tuần theo sân con</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky top-0 left-0 z-30 w-40 border-r border-b bg-background px-3 py-2 text-left font-medium"
            >
              Sân
            </th>
            {days.map((day) => {
              const isToday = day === today;
              return (
                <th
                  key={day}
                  scope="col"
                  aria-current={isToday ? "date" : undefined}
                  className={cn(
                    "sticky top-0 z-20 border-b px-2 py-2 text-left font-medium whitespace-nowrap",
                    isToday ? "bg-sky-100 text-foreground dark:bg-sky-950" : "bg-background",
                  )}
                >
                  {dayColumnLabel(day)}
                  {isToday && (
                    <>
                      <span className="sr-only">, hôm nay</span>
                      <span
                        aria-hidden="true"
                        className="ml-1.5 inline-block size-2 rounded-full bg-sky-700 align-middle dark:bg-sky-400"
                      />
                    </>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {courts.map((court) => (
            <tr key={court.id}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r border-b bg-background px-3 py-2 text-left align-top font-normal"
              >
                <span className="block font-semibold">{court.name}</span>
                <span className="block text-xs text-muted-foreground">{court.sport.name}</span>
                {!court.isActive && (
                  <span className="mt-1 inline-block rounded-full border border-zinc-300 bg-zinc-100 px-1.5 text-[11px] font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100">
                    Ngừng hoạt động
                  </span>
                )}
              </th>
              {days.map((day) => {
                const bookings = grouped.get(court.id)?.get(day) ?? NO_BOOKINGS;
                return (
                  <td
                    key={day}
                    className={cn(
                      "border-b px-1.5 py-1.5 align-top",
                      day === today && "bg-sky-50 dark:bg-sky-950/60",
                    )}
                  >
                    {bookings.length > 0 && (
                      <ul className="flex flex-col gap-1">
                        {bookings.map((b) => (
                          <li key={b.id}>
                            <button
                              type="button"
                              data-booking-id={b.id}
                              onClick={() => onOpen(b.id)}
                              className={cn(
                                "flex min-h-11 w-full flex-col items-start gap-1 rounded-md border px-2 py-1.5 text-left text-xs shadow-xs transition-colors",
                                "focus-ring",
                                BLOCK_CLASS[b.status],
                              )}
                            >
                              <span className="font-medium break-words">
                                <span className="tabular-nums">
                                  {b.startTime} – {b.endTime}
                                </span>{" "}
                                · {b.customer.name}
                              </span>
                              <BookingStatusBadge status={b.status} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

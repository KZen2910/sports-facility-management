"use client";

import { useId } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatWeekRange } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { AdminCalendar } from "../types";

// Hàng công cụ của /admin/calendar (design 4.2): ô chọn cụm (cụm trên URL không có trong danh sách
// đang hoạt động – cụm ngừng – thêm một mục riêng) + nhãn tuần "23/11 – 29/11/2026" và 3 nút
// "Tuần trước", "Tuần này", "Tuần sau" (icon + chữ, 44px).

type Props = {
  venues: readonly { id: number; name: string }[];
  venueId: number;
  /** Lịch đang xem: lấy tên cụm cho mục riêng khi cụm không có trong `venues`. */
  calendar: AdminCalendar | undefined;
  weekStart: string | null;
  onSelectVenue: (venueId: number) => void;
  onPrevWeek: () => void;
  onThisWeek: () => void;
  onNextWeek: () => void;
};

function extraVenueLabel(venueId: number, calendar: AdminCalendar | undefined): string {
  if (!calendar || calendar.venue.id !== venueId) return `Cụm #${venueId}`;
  return `${calendar.venue.name}${calendar.venue.isActive ? "" : " (Ngừng hoạt động)"}`;
}

export function CalendarToolbar({
  venues,
  venueId,
  calendar,
  weekStart,
  onSelectVenue,
  onPrevWeek,
  onThisWeek,
  onNextWeek,
}: Props) {
  const selectId = useId();
  const listed = venues.some((v) => v.id === venueId);
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex w-full flex-col gap-1.5 sm:max-w-sm">
        <label htmlFor={selectId} className="text-sm font-medium">
          Cụm sân
        </label>
        <select
          id={selectId}
          value={String(venueId)}
          onChange={(event) => onSelectVenue(Number(event.target.value))}
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:h-9"
        >
          {venues.map((v) => (
            <option key={v.id} value={String(v.id)}>
              {v.name}
            </option>
          ))}
          {!listed && <option value={String(venueId)}>{extraVenueLabel(venueId, calendar)}</option>}
        </select>
      </div>
      <WeekNav
        weekStart={weekStart}
        onPrev={onPrevWeek}
        onNext={onNextWeek}
        onThisWeek={onThisWeek}
      />
    </div>
  );
}

function WeekNav({
  weekStart,
  onPrev,
  onNext,
  onThisWeek,
}: {
  weekStart: string | null;
  onPrev: () => void;
  onNext: () => void;
  onThisWeek: () => void;
}) {
  const buttonClass = cn(TOUCH_TARGET, "flex-1 sm:flex-none");
  return (
    <nav aria-label="Chọn tuần" className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <p className="text-base font-semibold tabular-nums" aria-live="polite">
        <span className="sr-only">Tuần </span>
        {weekStart ? formatWeekRange(weekStart) : " "}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className={buttonClass}
          disabled={weekStart === null}
          onClick={onPrev}
        >
          <ChevronLeft aria-hidden="true" />
          Tuần trước
        </Button>
        <Button type="button" variant="outline" className={buttonClass} onClick={onThisWeek}>
          <CalendarDays aria-hidden="true" />
          Tuần này
        </Button>
        <Button
          type="button"
          variant="outline"
          className={buttonClass}
          disabled={weekStart === null}
          onClick={onNext}
        >
          Tuần sau
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

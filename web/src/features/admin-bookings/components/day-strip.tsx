"use client";

import { dayOfWeekOf } from "@/features/browse/dates";
import { formatWeekdayDate } from "@/lib/format";
import { cn } from "@/lib/utils";

// Dải 7 nút ngày của lịch tổng trên điện thoại (design 4.2, AC-05.2, Q14): nhóm nút có
// aria-pressed (không dùng tablist), mỗi nút ≥ 44 × 44px; tên đọc được = chữ đang hiện + thứ, ngày
// đầy đủ; hôm nay có chấm + "hôm nay".

const SHORT_DAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

type Props = {
  days: readonly string[];
  selected: string;
  today: string | null;
  onSelect: (day: string) => void;
};

export function DayStrip({ days, selected, today, onSelect }: Props) {
  return (
    <div
      role="group"
      aria-label="Chọn ngày trong tuần"
      data-testid="day-strip"
      className="grid grid-cols-7 gap-1"
    >
      {days.map((day) => {
        const active = day === selected;
        const isToday = day === today;
        return (
          <button
            key={day}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(day)}
            className={cn(
              "relative flex min-h-12 min-w-11 flex-col items-center justify-center rounded-lg border px-1 text-xs leading-tight transition-colors",
              "focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none",
              active
                ? "border-primary bg-primary font-semibold text-primary-foreground"
                : "bg-background hover:bg-muted",
              isToday && !active && "border-primary/60",
            )}
          >
            {/* Tên đọc được bắt đầu bằng đúng chữ đang hiện (WCAG 2.5.3): "T2 23, Thứ Hai, 23/11/2026, hôm nay" */}
            <span>{SHORT_DAY[dayOfWeekOf(day)]}</span>
            <span className="tabular-nums">
              <span className="sr-only"> </span>
              {day.slice(8, 10)}
            </span>
            <span className="sr-only">
              , {formatWeekdayDate(day, ", ")}
              {isToday ? ", hôm nay" : ""}
            </span>
            {isToday && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-1 size-1 rounded-full",
                  active ? "bg-primary-foreground" : "bg-primary",
                )}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

"use client";

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { dateChipLabel, dateOptionLabel } from "../dates";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Dải 14 ngày (design venue-browse 4.4, AC-04.4): radiogroup, mỗi nút role="radio" + aria-checked,
// phím ← → (và Home / End) chuyển ngày. Cuộn ngang TRONG dải (không cuộn trang); nút đang chọn tự
// cuộn vào giữa dải bằng scrollLeft (scrollIntoView có thể kéo cả trang).

type Props = {
  dates: readonly string[];
  today: string;
  value: string;
  onChange: (date: string) => void;
};

/** Phím của radiogroup (dải ngày, chọn sân con): vị trí mới theo vị trí hiện tại và vị trí cuối. */
export const RADIO_KEY_STEP: Record<string, (index: number, last: number) => number> = {
  ArrowRight: (i, last) => Math.min(i + 1, last),
  ArrowLeft: (i) => Math.max(i - 1, 0),
  Home: () => 0,
  End: (_i, last) => last,
};

export function DateStrip({ dates, today, value, onChange }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const button = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!list || !button) return;
    list.scrollLeft = button.offsetLeft - list.clientWidth / 2 + button.offsetWidth / 2;
  }, [value]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = RADIO_KEY_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step(index, dates.length - 1);
    onChange(dates[next]);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      {...tourAttr("date-strip")}
      aria-label="Chọn ngày xem lịch sân"
      className="relative -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"
    >
      {dates.map((date, index) => {
        const checked = date === value;
        const { top, bottom } = dateChipLabel(date, today);
        return (
          <button
            key={date}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={dateOptionLabel(date, today)}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(date)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-lg border text-xs leading-4 transition-colors focus-ring",
              checked
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background hover:bg-muted",
            )}
          >
            <span className={cn("font-medium", !checked && "text-muted-foreground")}>{top}</span>
            <span className="text-sm leading-5 font-semibold">{bottom}</span>
          </button>
        );
      })}
    </div>
  );
}

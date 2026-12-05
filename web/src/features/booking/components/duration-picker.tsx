"use client";

import { useRef, type KeyboardEvent } from "react";
import { Clock } from "lucide-react";
import { formatDuration, formatRangeFrom } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DurationOption } from "../options";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Thời lượng 1 giờ … 4 giờ (design booking 4.5, Figma DurationOption): lựa chọn không hợp lệ bị khoá
// (nền muted, viền nét đứt, chữ gạch ngang, aria-disabled). Dưới cùng là "Giờ chơi: 18:00 – 19:00"
// (đơn kết thúc nửa đêm hiện "23:00 – 24:00", Q-QA-02).

type Props = {
  options: readonly DurationOption[];
  value: number;
  start: string | null;
  onChange: (minutes: number) => void;
};

export function DurationPicker({ options, value, start, onChange }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const enabled = options.flatMap((o, i) => (o.selectable ? [i] : []));
  const valueIdx = options.findIndex((o) => o.minutes === value && o.selectable);
  const tabIdx = valueIdx >= 0 ? valueIdx : (enabled[0] ?? -1);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const pos = enabled.indexOf(index);
    const last = enabled.length - 1;
    let next: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = enabled[Math.min(pos + 1, last)];
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = enabled[Math.max(pos - 1, 0)];
    } else if (event.key === "Home") next = enabled[0];
    else if (event.key === "End") next = enabled[last];
    if (next === undefined) return;
    event.preventDefault();
    onChange(options[next].minutes);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={listRef}
        role="radiogroup"
        {...tourAttr("booking-duration")}
        aria-label="Chọn thời lượng"
        className="grid grid-cols-4 gap-2 lg:grid-cols-7"
      >
        {options.map((option, index) => {
          const checked = option.selectable && option.minutes === value;
          return (
            <button
              key={option.minutes}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={option.selectable ? undefined : true}
              tabIndex={index === tabIdx ? 0 : -1}
              onClick={() => option.selectable && onChange(option.minutes)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "flex h-11 items-center justify-center rounded-lg px-1 text-sm font-medium whitespace-nowrap transition-colors focus-ring",
                checked && "bg-primary text-primary-foreground",
                !checked && option.selectable && "border bg-background hover:bg-muted",
                !option.selectable &&
                  "cursor-not-allowed border border-dashed bg-muted text-muted-foreground line-through",
              )}
            >
              {formatDuration(option.minutes)}
            </button>
          );
        })}
      </div>
      {start !== null && (
        <p className="flex items-center gap-1.5 text-sm">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          Giờ chơi:
          <span className="font-semibold">{formatRangeFrom(start, value)}</span>
        </p>
      )}
    </div>
  );
}

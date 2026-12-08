"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type ImportFilter = "all" | "errors" | "warnings";

export const FILTER_OPTIONS: readonly { value: ImportFilter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "errors", label: "Chỉ dòng lỗi" },
  { value: "warnings", label: "Chỉ cảnh báo" },
];

/** Nhóm nút chọn một (role="radiogroup"): mũi tên đổi lựa chọn, chỉ lọc ở client. */
export function FilterGroup({
  value,
  onChange,
}: {
  value: ImportFilter;
  onChange: (value: ImportFilter) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const move = (event: KeyboardEvent, index: number) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + FILTER_OPTIONS.length) % FILTER_OPTIONS.length;
    onChange(FILTER_OPTIONS[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Lọc kết quả xem trước"
      className="grid grid-cols-3 gap-1 rounded-[10px] bg-muted p-1 lg:max-w-100"
    >
      {FILTER_OPTIONS.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              "focus-ring h-10 rounded-lg px-1 text-[13px] font-medium",
              selected ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

"use client";

import { cn } from "@/lib/utils";
import type { BookingMode } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// "Kiểu đặt" (design recurring-booking 4.2, BR-15): radio gốc của trình duyệt nên có sẵn phím mũi
// tên, Tab và nhãn cho trình đọc màn hình; ô radio ẩn, nhãn là chip cao 44px như chọn thời lượng.

const OPTIONS: ReadonlyArray<{ value: BookingMode; label: string }> = [
  { value: "once", label: "Một lần" },
  { value: "recurring", label: "Định kỳ hằng tuần" },
];

type Props = { value: BookingMode; onChange: (mode: BookingMode) => void };

export function BookingModePicker({ value, onChange }: Props) {
  return (
    <fieldset role="radiogroup" aria-labelledby="step-mode" className="min-w-0">
      <legend className="mb-3 p-0">
        <h2 id="step-mode" className="type-h2">
          Kiểu đặt
        </h2>
      </legend>
      <div className="grid grid-cols-2 gap-2 lg:max-w-md">
        {OPTIONS.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              {...(option.value === "recurring" ? tourAttr("booking-mode-recurring") : {})}
              className="relative block cursor-pointer"
            >
              <input
                type="radio"
                name="booking-mode"
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              />
              <span
                className={cn(
                  "flex h-11 items-center justify-center rounded-lg px-2 text-center text-sm font-medium transition-colors",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1",
                  checked
                    ? "bg-primary text-primary-foreground"
                    : "border bg-background hover:bg-muted",
                )}
              >
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

"use client";

import { RECURRING_WEEK_OPTIONS } from "../constants";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Ô "Số tuần" 2–12 (design recurring-booking 4.2): <select> gốc nên không nhập được giá trị sai
// (AC-01.4), dùng tốt trên điện thoại. Dưới ô là tóm tắt lịch khi đã chọn giờ.

type Props = {
  weeks: number;
  /** "Thứ Ba hằng tuần, 18:00 – 19:30, từ … đến … (8 buổi)"; null khi chưa chọn giờ. */
  summary: string | null;
  onChange: (weeks: number) => void;
};

export function WeeksPicker({ weeks, summary, onChange }: Props) {
  return (
    <div {...tourAttr("booking-weeks")} className="flex flex-col gap-2">
      <label htmlFor="recurring-weeks" className="text-sm font-medium">
        Số tuần
      </label>
      <select
        id="recurring-weeks"
        value={weeks}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full rounded-lg border bg-background px-3 text-base focus-ring sm:w-44"
      >
        {RECURRING_WEEK_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option} tuần
          </option>
        ))}
      </select>
      <p className="min-h-5 text-sm font-medium" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

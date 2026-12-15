"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

// Bảng nhiệt lấp đầy thứ × khung giờ (ADR-0033, AC-02.3, AC-02.7, QB-2). Từ md: <table> 7 hàng, mỗi ô
// ghi % (CHỮ) và nền 5 bậc pha từ --chart-1 với --background (tự đảo ở chế độ tối); ô "Đóng cửa" và
// hàng "Không có ngày trong kỳ" chỉ có chữ, không tô màu. Dưới md: ô chọn "Thứ" + thanh ngang theo
// khung giờ. Cả hai nhánh cùng nằm trong DOM, CSS chọn nhánh hiện (không đo window nên không lệch hydrate).

export type HeatCell = { hour: number; rate: number | null };
export type HeatDay = {
  dayOfWeek: number;
  label: string;
  /** Số ngày cùng thứ trong kỳ; 0 = "Không có ngày trong kỳ". */
  dayCount: number;
  cells: readonly HeatCell[];
};

export const NO_DAYS_TEXT = "Không có ngày trong kỳ";
export const CLOSED_TEXT = "Đóng cửa";

/** 5 bậc theo %: 0 hoặc đóng cửa → không tô (bậc 0); 1–20, 21–40, 41–60, 61–80, 81–100 → bậc 1..5. */
export function heatStep(rate: number | null): 0 | 1 | 2 | 3 | 4 | 5 {
  if (rate === null || rate <= 0) return 0;
  if (rate <= 20) return 1;
  if (rate <= 40) return 2;
  if (rate <= 60) return 3;
  if (rate <= 80) return 4;
  return 5;
}

// Bậc 4 là bậc gần nhất với ngưỡng đổi màu chữ (bậc ≥ 4 dùng chữ text-background): 72% cho tương phản
// 4,90:1 (sáng) / 4,88:1 (tối); 66% cũ chỉ 4,19:1. Bậc 1–3 (chữ foreground) ≥ 6,3:1, bậc 5 ≥ 7,0:1.
const MIX: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 12, 2: 28, 3: 46, 4: 72, 5: 88 };

function stepStyle(step: 0 | 1 | 2 | 3 | 4 | 5) {
  if (step === 0) return undefined;
  return {
    backgroundColor: `color-mix(in oklab, var(--chart-1) ${MIX[step]}%, var(--background))`,
  };
}

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

type Props = {
  hours: readonly number[];
  days: readonly HeatDay[];
  className?: string;
};

export function Heatmap({ hours, days, className }: Props) {
  const selectId = useId();
  const [selected, setSelected] = useState<number>(days[0]?.dayOfWeek ?? 1);
  const current = days.find((d) => d.dayOfWeek === selected) ?? days[0];

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Máy tính (md trở lên) */}
      <div
        className="hidden overflow-x-auto rounded-md focus-ring md:block"
        tabIndex={0}
        role="region"
        aria-label="Bảng nhiệt lấp đầy theo thứ và khung giờ, cuộn ngang để xem thêm"
        data-testid="heatmap-desktop"
      >
        <table className="w-full min-w-max table-fixed border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">Tỷ lệ lấp đầy theo thứ trong tuần và khung giờ</caption>
          <thead>
            <tr>
              <th scope="col" className="w-24 px-1 py-1 text-left font-medium">
                Thứ
              </th>
              {hours.map((hour) => (
                <th key={hour} scope="col" className="w-11 px-0.5 py-1 text-center font-normal">
                  {hourLabel(hour)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.dayOfWeek}>
                <th scope="row" className="px-1 py-1 text-left font-medium">
                  {day.label}
                </th>
                {day.dayCount === 0 ? (
                  <td
                    colSpan={hours.length}
                    className="px-2 py-2 text-center text-muted-foreground"
                    data-testid="no-days-row"
                  >
                    {NO_DAYS_TEXT}
                  </td>
                ) : (
                  day.cells.map((cell) => {
                    const step = heatStep(cell.rate);
                    return (
                      <td
                        key={cell.hour}
                        data-step={step}
                        data-testid="heat-cell"
                        style={stepStyle(step)}
                        className={cn(
                          "h-11 rounded-sm px-0.5 text-center align-middle tabular-nums lg:h-9",
                          step >= 4 ? "text-background" : "text-foreground",
                          cell.rate === null && "text-[10px] leading-tight text-muted-foreground",
                        )}
                      >
                        {cell.rate === null ? CLOSED_TEXT : `${cell.rate}%`}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Điện thoại (dưới md) */}
      <div className="flex flex-col gap-3 md:hidden" data-testid="heatmap-mobile">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={selectId} className="text-sm font-medium">
            Thứ
          </label>
          <select
            id={selectId}
            value={current?.dayOfWeek}
            onChange={(e) => setSelected(Number(e.target.value))}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {days.map((day) => (
              <option key={day.dayOfWeek} value={day.dayOfWeek}>
                {day.label}
                {day.dayCount === 0 ? ` (${NO_DAYS_TEXT.toLowerCase()})` : ""}
              </option>
            ))}
          </select>
        </div>
        {current &&
          (current.dayCount === 0 ? (
            <p className="text-sm text-muted-foreground">{NO_DAYS_TEXT}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {current.cells.map((cell) => (
                <li key={cell.hour} className="flex min-h-7 items-center gap-3 text-sm">
                  <span className="w-12 shrink-0 tabular-nums">{hourLabel(cell.hour)}</span>
                  <span aria-hidden="true" className="h-2 min-w-0 flex-1 rounded-r bg-muted">
                    <span
                      className="block h-full rounded-r-sm bg-chart-1"
                      style={{ width: `${cell.rate ?? 0}%` }}
                    />
                  </span>
                  <span className="w-20 shrink-0 text-right tabular-nums">
                    {cell.rate === null ? CLOSED_TEXT : `${cell.rate}%`}
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </div>

      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <li>Ít kín</li>
        {([1, 2, 3, 4, 5] as const).map((step) => (
          <li key={step}>
            <span
              aria-hidden="true"
              className="inline-block size-3 rounded-sm border"
              style={stepStyle(step)}
            />
            <span className="sr-only">Bậc {step}</span>
          </li>
        ))}
        <li>Rất kín</li>
        <li>Ô chỉ có chữ: đóng cửa hoặc không có ngày trong kỳ</li>
      </ul>
    </div>
  );
}

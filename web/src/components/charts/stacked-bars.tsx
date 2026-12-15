"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { columnWidth, useElementWidth, useRovingPoints } from "./chart-layout";
import { linearScale, niceTicks } from "./scale";
import { READOUT_IDLE } from "./time-series-chart";

// Cột chồng "Khách quay lại" (dưới) + "Khách mới" (trên) theo điểm (ADR-0033, AC-02.4). Cùng kỹ thuật
// với TimeSeriesChart (chart-layout.ts): SVG 1:1 cao cố định, điểm ≥ 44px, khung cuộn ngang khi hẹp, một
// điểm dừng Tab + mũi tên, mỗi cột có aria-label đủ câu. Mỗi đoạn cao đủ thì ghi số ngay trong đoạn; mọi số luôn có trong aria-label và
// bảng thay thế. Khoảng hở 2px giữa hai đoạn.

export type StackPoint = {
  key: string;
  axisLabel: string;
  summary: string;
  newCustomers: number;
  returningCustomers: number;
};

const LEFT = 36;
const TOP = 12;
const PLOT_H = 180;
const BOTTOM = 28;
const HEIGHT = TOP + PLOT_H + BOTTOM;
const LABEL_MIN_HEIGHT = 14;
// Số trên đoạn "Khách mới" (nền chart-4, cam): token chart-4-contrast (chữ tối) đạt 5,16:1 (sáng) và
// 7,65:1 (tối); chữ nền-trắng cũ chỉ 3,19:1 ở giao diện sáng. Đoạn "Khách quay lại" (chart-1) giữ fill-background.
const NEW_LABEL_FILL = "fill-chart-4-contrast";
export const STACK_REGION_LABEL =
  "Biểu đồ khách mới và khách quay lại theo thời gian, cuộn ngang để xem thêm";

export function StackedBars({
  points,
  regionLabel = STACK_REGION_LABEL,
  className,
}: {
  points: readonly StackPoint[];
  regionLabel?: string;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [regionRef, regionWidth] = useElementWidth<HTMLDivElement>();
  const roving = useRovingPoints(points.length);
  const n = points.length;
  const colW = columnWidth(n, regionWidth, LEFT);
  const width = LEFT + n * colW;
  const maxTotal = Math.max(0, ...points.map((p) => p.newCustomers + p.returningCustomers));
  const { max, ticks } = niceTicks(0, maxTotal, 4, { integer: true });
  const y = linearScale([0, max], [TOP + PLOT_H, TOP]);
  const barW = 24;

  const chart = (
    <svg
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={width}
      height={HEIGHT}
      className="block max-w-none shrink-0"
      focusable="false"
    >
      {ticks.map((tick) => (
        <g key={tick} aria-hidden="true">
          <line x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)} className="stroke-border" />
          <text
            x={LEFT - 6}
            y={y(tick)}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-muted-foreground"
            fontSize={11}
          >
            {tick}
          </text>
        </g>
      ))}
      {points.map((p, i) => {
        const cx = LEFT + i * colW + colW / 2;
        const base = y(0);
        const retH = base - y(p.returningCustomers);
        const newH = base - y(p.newCustomers);
        const gap = retH > 0 && newH > 0 ? 2 : 0;
        return (
          <g
            key={p.key}
            ref={roving.register(i)}
            tabIndex={roving.tabIndexOf(i)}
            role="img"
            aria-label={p.summary}
            data-testid="stack-point"
            className="outline-none focus-visible:[&_.hit]:stroke-ring"
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive((cur) => (cur === i ? null : cur))}
            onFocus={() => {
              setActive(i);
              roving.markFocused(i);
            }}
            onBlur={() => setActive((cur) => (cur === i ? null : cur))}
            onKeyDown={roving.onKeyDown(i)}
            onClick={() => setActive(i)}
          >
            <rect
              className={cn("hit", active === i ? "fill-muted" : "fill-transparent")}
              x={LEFT + i * colW}
              y={TOP}
              width={colW}
              height={PLOT_H}
              rx={4}
              strokeWidth={2}
            />
            {retH > 0 && (
              <rect
                x={cx - barW / 2}
                y={base - retH}
                width={barW}
                height={retH}
                className="fill-chart-1"
              />
            )}
            {newH > 0 && (
              <rect
                x={cx - barW / 2}
                y={base - retH - gap - newH}
                width={barW}
                height={newH}
                rx={4}
                className="fill-chart-4"
              />
            )}
            {retH >= LABEL_MIN_HEIGHT && (
              <text
                x={cx}
                y={base - retH / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-background"
                fontSize={11}
                aria-hidden="true"
              >
                {p.returningCustomers}
              </text>
            )}
            {newH >= LABEL_MIN_HEIGHT && (
              <text
                x={cx}
                y={base - retH - gap - newH / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                className={NEW_LABEL_FILL}
                fontSize={11}
                aria-hidden="true"
              >
                {p.newCustomers}
              </text>
            )}
            <text
              x={cx}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-muted-foreground"
              fontSize={11}
              aria-hidden="true"
            >
              {p.axisLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        ref={regionRef}
        className="overflow-x-auto rounded-md focus-ring"
        tabIndex={0}
        role="region"
        aria-label={regionLabel}
        data-testid="chart-scroll"
      >
        {chart}
      </div>
      <p data-testid="chart-readout" className="min-h-10 rounded-md bg-muted/50 px-3 py-2 text-sm">
        {(active === null ? undefined : points[active]?.summary) ?? READOUT_IDLE}
      </p>
    </div>
  );
}

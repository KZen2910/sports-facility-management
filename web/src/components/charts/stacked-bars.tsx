"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { linearScale, niceTicks } from "./scale";
import {
  MIN_POINT_WIDTH,
  SCROLL_FROM_POINTS,
  SCROLL_REGION_LABEL,
  READOUT_IDLE,
} from "./time-series-chart";

// Cột chồng "Khách quay lại" (dưới) + "Khách mới" (trên) theo điểm (ADR-0033, AC-02.4). Cùng kỹ thuật
// với TimeSeriesChart: SVG viewBox, điểm ≥ 44px, > 14 điểm cuộn trong khung, mỗi cột focus được và có
// aria-label đủ câu. Mỗi đoạn cao đủ thì ghi số ngay trong đoạn; mọi số luôn có trong aria-label và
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

export function StackedBars({
  points,
  className,
}: {
  points: readonly StackPoint[];
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const n = points.length;
  const width = LEFT + n * MIN_POINT_WIDTH;
  const scrolls = n > SCROLL_FROM_POINTS;
  const maxTotal = Math.max(0, ...points.map((p) => p.newCustomers + p.returningCustomers));
  const { max, ticks } = niceTicks(0, maxTotal, 4);
  const y = linearScale([0, max], [TOP + PLOT_H, TOP]);
  const barW = 24;

  const chart = (
    <svg
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={scrolls ? width : "100%"}
      height={scrolls ? HEIGHT : undefined}
      className={cn("block h-auto max-w-none", !scrolls && "w-full")}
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
        const cx = LEFT + i * MIN_POINT_WIDTH + MIN_POINT_WIDTH / 2;
        const base = y(0);
        const retH = base - y(p.returningCustomers);
        const newH = base - y(p.newCustomers);
        const gap = retH > 0 && newH > 0 ? 2 : 0;
        return (
          <g
            key={p.key}
            tabIndex={0}
            role="img"
            aria-label={p.summary}
            data-testid="stack-point"
            className="outline-none focus-visible:[&_.hit]:stroke-ring"
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive((cur) => (cur === i ? null : cur))}
            onFocus={() => setActive(i)}
            onBlur={() => setActive((cur) => (cur === i ? null : cur))}
            onClick={() => setActive(i)}
          >
            <rect
              className={cn("hit", active === i ? "fill-muted" : "fill-transparent")}
              x={LEFT + i * MIN_POINT_WIDTH + 1}
              y={TOP}
              width={MIN_POINT_WIDTH - 2}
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
                className="fill-background"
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
      {scrolls ? (
        <div
          className="overflow-x-auto rounded-md focus-ring"
          tabIndex={0}
          role="region"
          aria-label={SCROLL_REGION_LABEL}
          data-testid="chart-scroll"
        >
          {chart}
        </div>
      ) : (
        chart
      )}
      <p data-testid="chart-readout" className="min-h-10 rounded-md bg-muted/50 px-3 py-2 text-sm">
        {active === null ? READOUT_IDLE : points[active]?.summary}
      </p>
    </div>
  );
}

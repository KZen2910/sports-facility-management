"use client";

import { useState } from "react";
import { formatCompactNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { linearScale, niceTicks } from "./scale";

// Biểu đồ theo thời gian (ADR-0033, AC-02.1, AC-02.6, AC-02.7): hai cột Doanh thu / Chi phí cạnh nhau,
// đường Lợi nhuận (đường nền foreground + chấm có viền nền), đường nét đứt Doanh thu kỳ trước. SVG
// theo viewBox, mỗi điểm rộng tối thiểu 44px; quá 14 điểm thì khung cuộn ngang BÊN TRONG (tabIndex=0).
// Mỗi điểm là một <g tabIndex=0> có aria-label đủ câu; chi tiết hiện ở dòng "readout" dưới biểu đồ khi
// rê chuột, chạm hoặc focus bàn phím (không đo window nên không lệch hydrate). Miền trục luôn có 0.

export type TimePoint = {
  key: string;
  /** Nhãn ngắn dưới trục ("14/12", "12/2026"). */
  axisLabel: string;
  /** Câu đầy đủ cho aria-label và dòng chi tiết, do nơi gọi định dạng bằng lib/format. */
  summary: string;
  revenue: number;
  /** null = không có chi phí (lọc môn) → không vẽ cột chi phí. */
  cost: number | null;
  profit: number | null;
  previousRevenue: number | null;
};

export const MIN_POINT_WIDTH = 44;
export const SCROLL_FROM_POINTS = 14;
const LEFT = 52;
const TOP = 12;
const PLOT_H = 200;
const BOTTOM = 28;
const HEIGHT = TOP + PLOT_H + BOTTOM;

export const SCROLL_REGION_LABEL = "Biểu đồ theo thời gian, cuộn ngang để xem thêm";
export const READOUT_IDLE = "Rê chuột, chạm hoặc dùng phím Tab vào một cột để xem chi tiết.";

/** Cột bo 4px ở đầu dữ liệu (phía trên), chân phẳng sát đường gốc. */
function barPath(x: number, base: number, width: number, height: number): string {
  if (height <= 0) return "";
  const r = Math.min(4, width / 2, height);
  const top = base - height;
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${base} Z`;
}

type Props = {
  points: readonly TimePoint[];
  showPrevious: boolean;
  /** Tên các đường cho chú thích chữ trong aria của vùng cuộn (không bắt buộc). */
  className?: string;
};

export function TimeSeriesChart({ points, showPrevious, className }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const n = points.length;
  const colW = MIN_POINT_WIDTH;
  const width = LEFT + n * colW;
  const scrolls = n > SCROLL_FROM_POINTS;
  const hasCost = points.some((p) => p.cost !== null);

  const values: number[] = [];
  for (const p of points) {
    values.push(p.revenue);
    if (p.cost !== null) values.push(p.cost);
    if (p.profit !== null) values.push(p.profit);
    if (showPrevious && p.previousRevenue !== null) values.push(p.previousRevenue);
  }
  const { min, max, ticks } = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const y = linearScale([min, max], [TOP + PLOT_H, TOP]);
  const zeroY = y(0);
  const hasNegative = min < 0;

  const barW = hasCost ? 12 : 18;
  const gap = 3;
  const groupW = hasCost ? barW * 2 + gap : barW;
  const cx = (i: number) => LEFT + i * colW + colW / 2;

  const line = (pick: (p: TimePoint) => number | null): string => {
    let d = "";
    let pen = false;
    points.forEach((p, i) => {
      const v = pick(p);
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${cx(i)},${y(v)} `;
      pen = true;
    });
    return d.trim();
  };

  const profitPath = line((p) => p.profit);
  const previousPath = showPrevious ? line((p) => p.previousRevenue) : "";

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
          <line
            x1={LEFT}
            x2={width}
            y1={y(tick)}
            y2={y(tick)}
            className="stroke-border"
            strokeWidth={1}
          />
          <text
            x={LEFT - 6}
            y={y(tick)}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-muted-foreground"
            fontSize={11}
          >
            {formatCompactNumber(tick)}
          </text>
        </g>
      ))}
      {hasNegative && (
        <line
          data-testid="zero-line"
          x1={LEFT}
          x2={width}
          y1={zeroY}
          y2={zeroY}
          className="stroke-foreground"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      )}
      {points.map((p, i) => {
        const left = cx(i) - groupW / 2;
        return (
          <g
            key={p.key}
            tabIndex={0}
            role="img"
            aria-label={p.summary}
            data-testid="time-point"
            className="outline-none focus-visible:[&_.hit]:fill-muted focus-visible:[&_.hit]:stroke-ring"
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive((cur) => (cur === i ? null : cur))}
            onFocus={() => setActive(i)}
            onBlur={() => setActive((cur) => (cur === i ? null : cur))}
            onClick={() => setActive(i)}
          >
            <rect
              className={cn("hit", active === i ? "fill-muted" : "fill-transparent")}
              x={LEFT + i * colW + 1}
              y={TOP}
              width={colW - 2}
              height={PLOT_H}
              rx={4}
              strokeWidth={2}
            />
            <path
              d={barPath(left, zeroY, barW, zeroY - y(Math.max(0, p.revenue)))}
              className="fill-chart-1"
            />
            {p.cost !== null && (
              <path
                d={barPath(left + barW + gap, zeroY, barW, zeroY - y(Math.max(0, p.cost)))}
                className="fill-chart-4"
              />
            )}
            <text
              x={cx(i)}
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
      {previousPath && (
        <path
          data-testid="previous-line"
          d={previousPath}
          fill="none"
          className="stroke-chart-2"
          strokeWidth={2}
          strokeDasharray="5 4"
          aria-hidden="true"
          pointerEvents="none"
        />
      )}
      {profitPath && (
        <g aria-hidden="true" pointerEvents="none">
          <path
            data-testid="profit-line"
            d={profitPath}
            fill="none"
            className="stroke-foreground"
            strokeWidth={2}
          />
          {points.map((p, i) =>
            p.profit === null ? null : (
              <circle
                key={p.key}
                cx={cx(i)}
                cy={y(p.profit)}
                r={4}
                className="fill-background stroke-foreground"
                strokeWidth={2}
              />
            ),
          )}
        </g>
      )}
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
      <p
        data-testid="chart-readout"
        className="min-h-10 rounded-md bg-muted/50 px-3 py-2 text-sm tabular-nums"
      >
        {active === null ? READOUT_IDLE : points[active]?.summary}
      </p>
    </div>
  );
}

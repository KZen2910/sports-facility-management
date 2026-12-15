"use client";

import { useState } from "react";
import { formatCompactNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { columnWidth, useElementWidth, useRovingPoints } from "./chart-layout";
import { linearScale, niceTicks } from "./scale";

// Biểu đồ theo thời gian (ADR-0033, AC-02.1, AC-02.6, AC-02.7): hai cột Doanh thu / Chi phí cạnh nhau,
// đường Lợi nhuận (đường nền foreground + chấm có viền nền), đường nét đứt Doanh thu kỳ trước. SVG
// vẽ 1:1 theo pixel, CAO CỐ ĐỊNH (chart-layout.ts): mỗi điểm rộng tối thiểu 44px, khung rộng thì cột dãn
// (tối đa 120px), khung hẹp thì khung cuộn ngang BÊN TRONG. Mỗi điểm là một <g role="img"> có aria-label
// đủ câu; cả biểu đồ chỉ một điểm dừng Tab, mũi tên / Home / End đi giữa các điểm (roving tabindex); chi
// tiết hiện ở dòng "readout" dưới biểu đồ khi rê chuột, chạm hoặc focus. Miền trục luôn có 0.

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

export { MIN_POINT_WIDTH, MAX_POINT_WIDTH } from "./chart-layout";
const LEFT = 52;
const TOP = 12;
const PLOT_H = 200;
const BOTTOM = 28;
const HEIGHT = TOP + PLOT_H + BOTTOM;

export const SCROLL_REGION_LABEL =
  "Biểu đồ doanh thu, chi phí và lợi nhuận theo thời gian, cuộn ngang để xem thêm";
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
  /** Tên của vùng cuộn (aria-label); mỗi biểu đồ trên trang một tên riêng. */
  regionLabel?: string;
  className?: string;
};

export function TimeSeriesChart({
  points,
  showPrevious,
  regionLabel = SCROLL_REGION_LABEL,
  className,
}: Props) {
  const [active, setActive] = useState<number | null>(null);
  const [regionRef, regionWidth] = useElementWidth<HTMLDivElement>();
  const roving = useRovingPoints(points.length);
  const n = points.length;
  const colW = columnWidth(n, regionWidth, LEFT);
  const width = LEFT + n * colW;
  const hasCost = points.some((p) => p.cost !== null);

  const values: number[] = [];
  for (const p of points) {
    values.push(p.revenue);
    if (p.cost !== null) values.push(p.cost);
    if (p.profit !== null) values.push(p.profit);
    if (showPrevious && p.previousRevenue !== null) values.push(p.previousRevenue);
  }
  const { min, max, ticks } = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4, {
    integer: true,
  });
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
      width={width}
      height={HEIGHT}
      className="block max-w-none shrink-0"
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
            ref={roving.register(i)}
            tabIndex={roving.tabIndexOf(i)}
            role="img"
            aria-label={p.summary}
            data-testid="time-point"
            className="outline-none focus-visible:[&_.hit]:fill-muted focus-visible:[&_.hit]:stroke-ring"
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
      <p
        data-testid="chart-readout"
        className="min-h-10 rounded-md bg-muted/50 px-3 py-2 text-sm tabular-nums"
      >
        {(active === null ? undefined : points[active]?.summary) ?? READOUT_IDLE}
      </p>
    </div>
  );
}

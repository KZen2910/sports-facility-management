import { SPARK_HEIGHT, SPARK_WIDTH, buildSparkline, sparklineSummary } from "../sparkline";
import type { RevenueDay } from "../types";

// Đường xu hướng doanh thu theo ngày trong thẻ doanh thu (wave2 điểm 7): SVG thuần, không thư viện.
// Nét màu --primary, ngày sau hôm nay không vẽ (cắt ở `today`), 0 đồng cả kỳ → đường phẳng. Phần
// vẽ aria-hidden; trình đọc màn hình nghe một câu tóm tắt (sr-only). Chấm cuối là <span> đặt theo %
// (SVG kéo giãn không đều nên không vẽ chấm bằng <circle>). Không có `series` → không render gì.

export function Sparkline({
  series,
  today,
}: {
  series: readonly RevenueDay[] | undefined;
  today: string;
}) {
  const spark = buildSparkline(series, today);
  if (!spark) return null;
  const last = spark.points[spark.points.length - 1];
  return (
    <div className="relative mt-2 h-10 w-full" data-testid="sparkline">
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        preserveAspectRatio="none"
        className="size-full overflow-visible"
      >
        <polygon points={spark.area} className="fill-primary/10" />
        <polyline
          points={spark.line}
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
        style={{
          left: `${(last.x / SPARK_WIDTH) * 100}%`,
          top: `${(last.y / SPARK_HEIGHT) * 100}%`,
        }}
      />
      <p className="sr-only">{sparklineSummary(spark)}</p>
    </div>
  );
}

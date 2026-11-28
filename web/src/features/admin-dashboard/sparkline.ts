import { formatDayMonthString, formatVnd } from "@/lib/format";
import type { RevenueDay } from "./types";

// Dữ liệu thuần cho sparkline của thẻ doanh thu (wave2 điểm 7). Tách khỏi component để test không
// cần DOM. Ngày là chuỗi "yyyy-MM-dd" theo lịch VN nên so sánh chuỗi = so sánh ngày; "hôm nay" lấy
// từ API (kỳ `today`.to), không đọc đồng hồ máy.

export const SPARK_WIDTH = 100;
export const SPARK_HEIGHT = 32;
/** Chừa lề trên / dưới để nét không bị cắt ở mép khung. */
const PAD = 3;

export type SparkPoint = { date: string; amount: string; x: number; y: number };

export type Sparkline = {
  points: SparkPoint[];
  /** Đường gấp khúc "x,y x,y ..." cho <polyline>. */
  line: string;
  /** Đường khép kín xuống đáy cho vùng tô mờ. */
  area: string;
  /** Ngày có doanh thu cao nhất; null khi mọi ngày là 0. */
  peak: RevenueDay | null;
};

const toNumber = (amount: string): number => {
  const value = Number(amount);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

const round = (value: number): number => Math.round(value * 100) / 100;

/**
 * Dựng sparkline từ `series` (x theo cả kỳ, y theo thấp nhất → cao nhất), bỏ mọi ngày sau `today` (giờ VN). Dưới 2 điểm → null (không vẽ).
 * Mọi ngày 0 → đường phẳng ở đáy. Tiền chỉ đổi sang số để tính toạ độ, không để hiển thị.
 */
export function buildSparkline(
  series: readonly RevenueDay[] | undefined,
  today: string,
): Sparkline | null {
  if (!series) return null;
  const days = series.filter((day) => day.date <= today);
  if (days.length < 2) return null;

  const values = days.map((day) => toNumber(day.amount));
  const max = Math.max(...values);
  const min = Math.min(...values);
  const usable = SPARK_HEIGHT - PAD * 2;
  // x theo CẢ kỳ (series đủ ngày, kể cả ngày chưa tới): đường dừng ở hôm nay, phần còn lại để trống
  const span = Math.max(1, series.length - 1);
  const points = days.map((day, i): SparkPoint => {
    const x = round((i / span) * SPARK_WIDTH);
    // Thang từ ngày thấp nhất tới cao nhất để thấy xu hướng; bằng nhau: phẳng (0 đồng → sát đáy)
    const flat = max === 0 ? SPARK_HEIGHT - PAD : SPARK_HEIGHT / 2;
    const y =
      max === min ? flat : round(SPARK_HEIGHT - PAD - ((values[i] - min) / (max - min)) * usable);
    return { date: day.date, amount: day.amount, x, y };
  });

  let peak: RevenueDay | null = null;
  if (max > 0) {
    const index = values.indexOf(max);
    peak = { date: days[index].date, amount: days[index].amount };
  }
  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const last = points[points.length - 1];
  const area = `0,${SPARK_HEIGHT} ${line} ${last.x},${SPARK_HEIGHT}`;
  return { points, line, area, peak };
}

/** Câu tóm tắt cho trình đọc màn hình: "Cao nhất 1.200.000 ₫ ngày 25/11". */
export function sparklineSummary(spark: Sparkline): string {
  if (!spark.peak) return "Chưa có doanh thu trong các ngày này";
  return `Cao nhất ${formatVnd(spark.peak.amount)} ngày ${formatDayMonthString(spark.peak.date)}`;
}

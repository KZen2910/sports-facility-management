import {
  formatDateRangeString,
  formatDateString,
  formatDayMonthString,
  formatInteger,
  formatMonthString,
  formatPoints,
  formatSignedPercent,
  formatSignedVnd,
  formatTime,
  formatVnd,
} from "@/lib/format";
import type { AnalyticsGroup, Direction, Metric, TimeseriesPoint } from "./types";

// Chữ hiển thị của trang Thống kê (design 4.3, AC-02.6, AC-04.4). Hàm thuần có test; component không tự
// viết Intl mà gọi các hàm này (định dạng gốc ở lib/format.ts).

export const PARTIAL_SUFFIX = "(một phần)";
export const LOSS_WORD = "Lỗ";

export type CompareTone = "good" | "bad" | "neutral";
export type CompareResult = { text: string; tone: CompareTone };

/** Số tiền chuỗi âm (không tính "-0"). */
export const isNegativeAmount = (amount: string): boolean => /^-\d*[1-9]/.test(amount.trim());

/** "−3.800.000 ₫ (Lỗ)" cho số âm; số khác như formatSignedVnd. */
export function profitText(amount: string): string {
  const text = formatSignedVnd(amount);
  return isNegativeAmount(amount) ? `${text} (${LOSS_WORD})` : text;
}

const ARROW: Record<Exclude<Direction, "same">, string> = { up: "▲", down: "▼" };

/**
 * Dòng so sánh % với kỳ trước (admin-dashboard BR-04): "▲ 12% so với kỳ trước", "dưới 1%", "Không đổi",
 * "Kỳ trước chưa có <noun>". `lowerIsBetter`: chi phí tăng là xấu.
 */
export function metricCompare(
  metric: Pick<Metric<unknown>, "direction" | "changePercent" | "previous">,
  noun: string,
  lowerIsBetter = false,
): CompareResult {
  const { direction, changePercent } = metric;
  if (direction === null) return { text: `Kỳ trước chưa có ${noun}`, tone: "neutral" };
  if (direction === "same") return { text: "Không đổi", tone: "neutral" };
  if (changePercent === null) {
    return direction === "up"
      ? { text: `Kỳ trước chưa có ${noun}`, tone: "neutral" }
      : { text: "Không đổi", tone: "neutral" };
  }
  const size = Math.abs(changePercent);
  const amount = size < 1 ? "dưới 1%" : `${formatInteger(size)}%`;
  const good = lowerIsBetter ? direction === "down" : direction === "up";
  return { text: `${ARROW[direction]} ${amount} so với kỳ trước`, tone: good ? "good" : "bad" };
}

/** Chênh lệch tiền (lợi nhuận): "▲ 2.000.000 ₫ so với kỳ trước". */
export function moneyDiffCompare(diff: string | null): CompareResult | null {
  if (diff === null) return null;
  if (/^-?0+$/.test(diff.trim())) return { text: "Không đổi", tone: "neutral" };
  const negative = isNegativeAmount(diff);
  const body = formatVnd(negative ? diff.trim().slice(1) : diff);
  return {
    text: `${negative ? "▼" : "▲"} ${body} so với kỳ trước`,
    tone: negative ? "bad" : "good",
  };
}

/** Chênh lệch điểm %: "▼ 3 điểm % so với kỳ trước". `lowerIsBetter` cho tỷ lệ huỷ. */
export function pointsCompare(diff: number | null, lowerIsBetter = false): CompareResult | null {
  if (diff === null) return null;
  if (diff === 0) return { text: "Không đổi", tone: "neutral" };
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return {
    text: `${diff > 0 ? "▲" : "▼"} ${formatPoints(Math.abs(diff))} so với kỳ trước`,
    tone: good ? "good" : "bad",
  };
}

/** Nhãn rõ ràng của một điểm: ngày "14/12/2026", tuần "14/12 – 20/12", tháng "12/2026". */
export function pointLabel(
  point: Pick<TimeseriesPoint, "key" | "from" | "to" | "partial">,
  group: AnalyticsGroup,
): string {
  let label: string;
  if (group === "day") label = formatDayMonthString(point.key);
  else if (group === "month") label = formatMonthString(point.key);
  else label = formatDateRangeString(point.from, point.to);
  return point.partial ? `${label} ${PARTIAL_SUFFIX}` : label;
}

/** Nhãn ngắn dưới trục: ngày "14/12", tuần "14/12", tháng "12/2026". */
export function pointAxisLabel(
  point: Pick<TimeseriesPoint, "key" | "from">,
  group: AnalyticsGroup,
): string {
  if (group === "month") return formatMonthString(point.key);
  return formatDayMonthString(group === "week" ? point.from : point.key);
}

/** Câu đầy đủ của một điểm (aria-label và dòng chi tiết, AC-02.6). */
export function pointSummary(
  point: TimeseriesPoint,
  group: AnalyticsGroup,
  showPrevious: boolean,
): string {
  const parts = [`Doanh thu ${formatSignedVnd(point.revenue)}`];
  if (point.cost !== null) parts.push(`Chi phí ${formatSignedVnd(point.cost)}`);
  if (point.profit !== null) parts.push(`Lợi nhuận ${profitText(point.profit)}`);
  parts.push(`${formatInteger(point.count)} đơn`);
  if (showPrevious && point.previousRevenue !== null) {
    parts.push(`Doanh thu kỳ trước ${formatSignedVnd(point.previousRevenue)}`);
  }
  return `${pointLabel(point, group)}: ${parts.join(", ")}`;
}

/** "Cập nhật lúc HH:mm" theo serverTime MỚI NHẤT (giờ VN, không dùng đồng hồ máy khách). */
export function lastUpdatedText(serverTimes: readonly (string | undefined)[]): string | null {
  let latest: number | null = null;
  for (const value of serverTimes) {
    if (value === undefined) continue;
    const time = Date.parse(value);
    if (Number.isNaN(time)) continue;
    if (latest === null || time > latest) latest = time;
  }
  return latest === null ? null : `Cập nhật lúc ${formatTime(latest)}`;
}

/** Nhãn kỳ ở dòng mô tả: "15/11/2026 – 14/12/2026". */
export const rangeCaption = (from: string, to: string): string =>
  `${formatDateString(from)} – ${formatDateString(to)}`;

/** "86 đơn". */
export const orderCountText = (count: number): string => `${formatInteger(count)} đơn`;

/** "4% (4 / 90 đơn)". */
export const rateText = (rate: number | null): string =>
  rate === null ? "—" : formatSignedPercent(rate);

/** Tên chỉ số rỗng "—" cho số tiền không có (0 đơn). */
export const optionalVnd = (amount: string | null): string =>
  amount === null ? "—" : formatVnd(amount);

/** Phần trăm của `part` trên `total` (chuỗi số nguyên), làm tròn nửa lên, qua BigInt; total 0 → 0. */
export function sharePercent(part: string, total: string): number {
  const p = BigInt(part);
  const t = BigInt(total);
  if (t <= BigInt(0)) return 0;
  return Number((p * BigInt(200) + t) / (t * BigInt(2)));
}

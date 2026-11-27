import { vnMinuteOfDay, vnToday } from "@/features/browse/dates";
import {
  formatDateRangeString,
  formatDateString,
  formatInteger,
  formatMonthString,
  formatTime,
} from "@/lib/format";
import type { OccupancyHour, PeriodKey, RevenuePeriod } from "./types";

// Chữ hiển thị của trang tổng quan (design 4.1, 4.3). Hàm thuần, có test; component không viết Intl
// mà gọi các hàm này (định dạng gốc ở lib/format.ts).

export const PERIOD_TITLES: Readonly<Record<PeriodKey, string>> = {
  today: "Hôm nay",
  week: "Tuần này",
  month: "Tháng này",
};

const PREVIOUS_LABELS: Readonly<Record<PeriodKey, string>> = {
  today: "hôm qua",
  week: "tuần trước",
  month: "tháng trước",
};

/**
 * Nhãn kỳ ở góc thẻ doanh thu: hôm nay "26/11/2026"; tuần "23/11 – 29/11" (tuần vắt năm ghi đủ năm
 * hai đầu "28/12/2026 – 03/01/2027"); tháng "11/2026".
 */
export function periodCaption(key: PeriodKey, from: string, to: string): string {
  if (key === "today") return formatDateString(from);
  if (key === "month") return formatMonthString(from);
  return formatDateRangeString(from, to);
}

export type CompareTone = "up" | "down" | "neutral";
export type CompareResult = { text: string; tone: CompareTone };

/**
 * Dòng so sánh với kỳ trước (AC-01.2, BR-04, TL-5). Mũi tên luôn là chữ trong chuỗi (không chỉ dựa
 * vào màu). Chiều lấy theo `direction` (dấu chính xác của API); % 0 mà vẫn tăng / giảm → "dưới 1%".
 * Kỳ trước 0: kỳ này > 0 → "Kỳ trước chưa có doanh thu", cùng 0 → "Không đổi". % lớn hiện đủ số có
 * ngăn nghìn ("▲ 23.900% …", Q-QA-05).
 */
export function compareText(
  period: Pick<RevenuePeriod, "key" | "direction" | "changePercent">,
): CompareResult {
  const { key, direction, changePercent } = period;
  if (direction === "same") return { text: "Không đổi", tone: "neutral" };
  if (changePercent === null) {
    return direction === "up"
      ? { text: "Kỳ trước chưa có doanh thu", tone: "neutral" }
      : { text: "Không đổi", tone: "neutral" };
  }
  const arrow = direction === "up" ? "▲" : "▼";
  const size = Math.abs(changePercent);
  const amount = size < 1 ? "dưới 1%" : `${formatInteger(size)}%`;
  return {
    text: `${arrow} ${amount} so với ${PREVIOUS_LABELS[key]}`,
    tone: direction === "up" ? "up" : "down",
  };
}

/** "n đơn" của thẻ doanh thu / ô số. */
export const orderCountText = (count: number): string => `${formatInteger(count)} đơn`;

/** Ngưỡng "Vắng" (BR-06): so trên % đã làm tròn (Q-QA-03). */
export const LOW_RATE = 30;

/** Khung "Vắng": có sức chứa và % đã làm tròn < 30 (0% cũng vắng; "Đóng cửa" không vắng). */
export const isLowRate = (rate: number | null): boolean => rate !== null && rate < LOW_RATE;

/** % vẽ thanh / cột, kẹp 0..100 để không phần tử nào vượt khung (phòng dữ liệu lỗi). */
export const barPercent = (rate: number | null): number =>
  rate === null || !Number.isFinite(rate) ? 0 : Math.min(100, Math.max(0, rate));

/** Chữ % của một khung: "75%"; "Đóng cửa" → "–" (chỉ để nhìn, trình đọc màn hình đọc "Đóng cửa"). */
export const rateText = (hour: Pick<OccupancyHour, "rate">): string =>
  hour.rate === null ? "–" : `${formatInteger(hour.rate)}%`;

/** Chú thích biểu đồ: "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất (20/11 – 26/11)". */
export function occupancyCaption(range: number, from: string, to: string): string {
  return `Tỷ lệ lấp đầy theo khung giờ, ${range} ngày gần nhất (${formatDateRangeString(from, to)})`;
}

/** Nhãn ô "Khoảng". */
export const rangeLabel = (range: number): string => `${range} ngày gần nhất`;

/**
 * "Cập nhật lúc HH:mm" theo serverTime MỚI NHẤT trong các khối đã tải (giờ VN, không dùng đồng hồ
 * máy khách – AC-04.3). Chưa khối nào tải xong → null.
 */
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

/** Khung cao nhất (cột "Cao điểm"): chỉ số của khung có % lớn nhất và > 0; trùng thì lấy khung đầu. */
export function peakHourIndex(hours: readonly Pick<OccupancyHour, "rate">[]): number | null {
  let best: number | null = null;
  hours.forEach((hour, i) => {
    if (hour.rate === null || hour.rate <= 0) return;
    if (best === null || hour.rate > (hours[best].rate ?? 0)) best = i;
  });
  return best;
}

/** Chữ tooltip của một khung: "18:00 · 84% · 352/420 phút"; "Đóng cửa" thì "05:00 · Đóng cửa". */
export function hourTooltipText(
  hour: Pick<OccupancyHour, "label" | "rate" | "bookedMinutes" | "capacityMinutes">,
): string {
  if (hour.rate === null) return `${hour.label} · Đóng cửa`;
  const booked = formatInteger(hour.bookedMinutes);
  const capacity = formatInteger(hour.capacityMinutes);
  return `${hour.label} · ${formatInteger(hour.rate)}% · ${booked}/${capacity} phút`;
}

export type NowMarker = {
  /** Chỉ số khung giờ đang diễn ra. */
  index: number;
  /** Vị trí tính theo khung: 3,5 = giữa khung thứ tư (đếm từ 0). */
  position: number;
};

/**
 * Vạch "Bây giờ" (wave2 điểm 8): chỉ khi khoảng biểu đồ kết thúc ở hôm nay (giờ VN) và giờ hiện tại
 * rơi vào một khung có trong biểu đồ. `now` do người gọi đưa vào (không đọc đồng hồ ở đây).
 */
export function nowMarker(
  hours: readonly Pick<OccupancyHour, "hour">[],
  to: string,
  now: Date,
): NowMarker | null {
  if (to !== vnToday(now)) return null;
  const minute = vnMinuteOfDay(now);
  const index = hours.findIndex((h) => minute >= h.hour * 60 && minute < (h.hour + 1) * 60);
  if (index === -1) return null;
  return { index, position: index + (minute - hours[index].hour * 60) / 60 };
}

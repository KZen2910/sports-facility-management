import { formatVndSpoken } from "@/lib/format";
import { DAY_ORDER, dayLabel, isDayOfWeek, type DayOfWeek } from "@/features/pricing/days";

// Nhãn nhóm ngày của bảng giá công khai (design venue-browse 2.2, Q-QA-05, TC-115).

/**
 * - Đủ 7 ngày → "Cả tuần".
 * - Còn lại: sắp Thứ 2 → Chủ nhật (không vòng Chủ nhật → Thứ 2), tách đoạn ngày liên tiếp.
 *   Đoạn 1 ngày → "Thứ 4"; 2 ngày → "Thứ 7, Chủ nhật"; ≥ 3 ngày → "Thứ 2 – Thứ 6". Nối đoạn bằng ", ".
 */
export function priceGroupLabel(days: readonly number[]): string {
  const set = new Set(days.filter(isDayOfWeek));
  if (set.size === 7) return "Cả tuần";

  const runs: DayOfWeek[][] = [];
  let lastIndex = -2;
  DAY_ORDER.forEach((day, index) => {
    if (!set.has(day)) return;
    if (index === lastIndex + 1) runs[runs.length - 1].push(day);
    else runs.push([day]);
    lastIndex = index;
  });

  return runs
    .map((run) =>
      run.length >= 3
        ? `${dayLabel(run[0])} – ${dayLabel(run[run.length - 1])}`
        : run.map(dayLabel).join(", "),
    )
    .join(", ");
}

/** Nhóm không có khung giá nào (AC-03.2). */
export const NO_PRICE_LABEL = "Chưa nhận đặt";

/** Số tiền VND dạng chuỗi ("120000", "120000.00") → BigInt; chuỗi sai dạng → null. Không dùng Number / Float. */
function vndToBigInt(value: string): bigint | null {
  const match = /^(\d+)(?:\.0+)?$/.exec(value.trim());
  return match ? BigInt(match[1]) : null;
}

export type PriceTier = "peak" | "value";

export const PRICE_TIER_LABEL: Record<PriceTier, string> = { peak: "Cao điểm", value: "Giá tốt" };

type PricedSlot = { startTime: string; pricePerHour: string };

/**
 * Nhãn bậc giá của MỘT nhóm ngày (ui-polish-2 4.1): khung giá cao nhất → "peak", thấp nhất → "value".
 * Nhóm còn < 2 khung hợp lệ hoặc mọi khung cùng giá → Map rỗng. Nhiều khung cùng mức thì gắn cho tất cả;
 * khung ở giữa không nhãn. Tiền so bằng BigInt, giá sai dạng bị bỏ qua.
 */
export function priceTiers(slots: readonly PricedSlot[]): Map<string, PriceTier> {
  const priced = slots.flatMap((slot) => {
    const price = vndToBigInt(slot.pricePerHour);
    return price === null ? [] : [{ startTime: slot.startTime, price }];
  });
  const result = new Map<string, PriceTier>();
  if (priced.length < 2) return result;
  const max = priced.reduce((a, b) => (b.price > a ? b.price : a), priced[0].price);
  const min = priced.reduce((a, b) => (b.price < a ? b.price : a), priced[0].price);
  if (max === min) return result;
  for (const slot of priced) {
    if (slot.price === max) result.set(slot.startTime, "peak");
    else if (slot.price === min) result.set(slot.startTime, "value");
  }
  return result;
}

/** Các khung CAO ĐIỂM của một nhóm ngày (giữ cho chỗ dùng cũ): tập `startTime` có nhãn "peak". */
export function peakSlotStarts(slots: readonly PricedSlot[]): Set<string> {
  return new Set(
    [...priceTiers(slots)].filter(([, tier]) => tier === "peak").map(([start]) => start),
  );
}

/** Câu đọc liền mạch cho một hàng giá: "05:00 đến 17:00, 120.000 đồng một giờ, Giá tốt". */
export function priceRowSpeech(
  slot: { startTime: string; endTime: string; pricePerHour: string },
  tier?: PriceTier,
): string {
  const parts = [
    `${slot.startTime} đến ${slot.endTime}`,
    `${formatVndSpoken(slot.pricePerHour)} một giờ`,
  ];
  if (tier) parts.push(PRICE_TIER_LABEL[tier]);
  return parts.join(", ");
}

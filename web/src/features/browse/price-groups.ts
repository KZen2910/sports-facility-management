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

/**
 * Các khung giờ CAO ĐIỂM của một nhóm ngày (nhãn "Cao điểm" mùa Noel, Q6): khung có giá/giờ CAO NHẤT,
 * chỉ khi cao hơn khung rẻ nhất; nhiều khung cùng giá cao nhất thì đánh dấu cả. Nhóm 1 khung hoặc
 * mọi khung cùng giá → rỗng. Trả về tập `startTime` của các khung đó.
 */
export function peakSlotStarts(
  slots: readonly { startTime: string; pricePerHour: string }[],
): Set<string> {
  const priced = slots.flatMap((slot) => {
    const price = vndToBigInt(slot.pricePerHour);
    return price === null ? [] : [{ startTime: slot.startTime, price }];
  });
  if (priced.length < 2) return new Set();
  const max = priced.reduce((a, b) => (b.price > a ? b.price : a), priced[0].price);
  const min = priced.reduce((a, b) => (b.price < a ? b.price : a), priced[0].price);
  if (max === min) return new Set();
  return new Set(priced.filter((slot) => slot.price === max).map((slot) => slot.startTime));
}

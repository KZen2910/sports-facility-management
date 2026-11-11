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

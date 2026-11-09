// Ngày trong tuần của bảng giá (BR-02): API dùng 0 = Chủ nhật … 6 = Thứ 7; giao diện hiển thị
// Thứ 2 → Chủ nhật.

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Thứ tự hiển thị: Thứ 2 → Chủ nhật. */
export const DAY_ORDER: readonly DayOfWeek[] = [1, 2, 3, 4, 5, 6, 0];

/** Ngày mặc định khi URL thiếu / sai, và ngày mở khi bấm "Thêm khung giá" (Thứ 2). */
export const DEFAULT_DAY: DayOfWeek = 1;

const LABELS: Record<DayOfWeek, string> = {
  0: "Chủ nhật",
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
};

const SHORT_LABELS: Record<DayOfWeek, string> = {
  0: "CN",
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
};

/** Chọn nhanh khi sao chép (Q4): ngày thường T2–T6, cuối tuần T7 + CN. */
export const WEEKDAYS: readonly DayOfWeek[] = [1, 2, 3, 4, 5];
export const WEEKEND: readonly DayOfWeek[] = [6, 0];

export const isDayOfWeek = (value: number): value is DayOfWeek =>
  Number.isInteger(value) && value >= 0 && value <= 6;

/** 1 → "Thứ 2", 0 → "Chủ nhật". */
export const dayLabel = (day: DayOfWeek): string => LABELS[day];

/** 1 → "T2", 0 → "CN" (tab ở màn hẹp). */
export const dayShortLabel = (day: DayOfWeek): string => SHORT_LABELS[day];

/** Sắp theo thứ tự hiển thị (Thứ 2 → Chủ nhật), bỏ trùng. */
export const sortDays = (days: Iterable<DayOfWeek>): DayOfWeek[] => {
  const set = new Set(days);
  return DAY_ORDER.filter((d) => set.has(d));
};

/** [3, 2] → "Thứ 3, Thứ 4". */
export const joinDayLabels = (days: Iterable<DayOfWeek>): string =>
  sortDays(days).map(dayLabel).join(", ");

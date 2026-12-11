// Chủ đề theo mùa cho nút Sáng / Tối trên thanh điều hướng. Phần thuần (không React, không DOM) để
// test được. Bước này cấu hình nằm trong code (DEFAULT_SEASONS); sau này Quản lý chỉnh trong admin thì
// chỉ cần truyền danh sách khác vào activeSeason, component không đổi.

export type SeasonId = "noel";

/** Ngày trong năm theo lịch Việt Nam (tháng 1–12). */
export type MonthDay = { month: number; day: number };

/** Khoảng hiện chủ đề, tính cả hai đầu. `end` trước `start` nghĩa là vắt qua năm mới. */
export type SeasonWindow = { id: SeasonId; start: MonthDay; end: MonthDay };

export const DEFAULT_SEASONS: readonly SeasonWindow[] = [
  { id: "noel", start: { month: 12, day: 1 }, end: { month: 1, day: 6 } },
];

/** Việt Nam không đổi giờ mùa hè: luôn UTC+7. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Ngày theo giờ Việt Nam của một thời điểm (không phụ thuộc múi giờ máy chạy). */
export function vnMonthDay(now: Date): MonthDay {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return { month: vn.getUTCMonth() + 1, day: vn.getUTCDate() };
}

const key = ({ month, day }: MonthDay) => month * 100 + day;

export function inWindow(today: MonthDay, window: Pick<SeasonWindow, "start" | "end">): boolean {
  const t = key(today);
  const s = key(window.start);
  const e = key(window.end);
  return s <= e ? t >= s && t <= e : t >= s || t <= e;
}

/** Chủ đề đang diễn ra (cái đầu tiên khớp), hoặc null nếu ngoài mùa. */
export function activeSeason(
  now: Date,
  seasons: readonly SeasonWindow[] = DEFAULT_SEASONS,
): SeasonId | null {
  const today = vnMonthDay(now);
  return seasons.find((s) => inWindow(today, s))?.id ?? null;
}

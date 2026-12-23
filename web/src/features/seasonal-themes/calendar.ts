import {
  dayOfYear,
  formatMonthDay,
  isLunarConfig,
  lunarWindow,
  overlapDays,
  resolveSeason,
  vnMonthDay,
  type MonthDay,
  type SeasonId,
  type SeasonMode,
  type SeasonWindow,
} from "@/lib/seasonal-theme";
import { currentOrNextTet, tetWindowOf } from "@/lib/tet-calendar";
import type { AdminSeasonalTheme } from "./schema";

// Phần thuần của dải "Lịch mùa" và chip trạng thái ở /admin/settings (thiết kế lại 2026-12). Ngày tính theo
// năm thường 365 ngày, cùng quy ước với overlapDays; không gọi API, không đụng DOM.

export const YEAR_DAYS = 365;

/** Đoạn ngày liên tiếp trong năm, tính cả hai đầu (1–365). */
export type Segment = { from: number; to: number };

/** Khoảng ngày chia thành 1 đoạn, hoặc 2 đoạn khi vắt qua năm mới. */
export function segmentsOf(window: SeasonWindow): Segment[] {
  const start = dayOfYear(window.start);
  const end = dayOfYear(window.end);
  return start <= end
    ? [{ from: start, to: end }]
    : [
        { from: 1, to: end },
        { from: start, to: YEAR_DAYS },
      ];
}

/** Vị trí trái và độ rộng (phần trăm của cả năm) của một đoạn. */
export const segmentBox = ({ from, to }: Segment) => ({
  left: ((from - 1) / YEAR_DAYS) * 100,
  width: ((to - from + 1) / YEAR_DAYS) * 100,
});

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** 12 tháng với vị trí trái và độ rộng theo phần trăm của cả năm. */
export const MONTHS = DAYS_IN_MONTH.map((days, index) => {
  const first = DAYS_IN_MONTH.slice(0, index).reduce((sum, n) => sum + n, 0) + 1;
  return { label: `T${index + 1}`, ...segmentBox({ from: first, to: first + days - 1 }) };
});

/** Vị trí ngày hôm nay (giữa ngày) theo phần trăm của cả năm. */
export const todayPercent = (now: Date): number =>
  ((dayOfYear(vnMonthDay(now)) - 0.5) / YEAR_DAYS) * 100;

/** Khoảng ngày cấu hình của chủ đề (kể cả khi Luôn bật / Tắt); null khi Tết đã hết bảng ngày. */
function windowOf(theme: AdminSeasonalTheme, now: Date): SeasonWindow | null {
  return isLunarConfig(theme) ? lunarWindow(now) : { start: theme.start, end: theme.end };
}

export type LaneOverlap = { withName: string; window: SeasonWindow; segments: Segment[] };

export type Lane = {
  id: SeasonId;
  name: string;
  mode: SeasonMode;
  /** Các đoạn tô màu: Luôn bật = cả năm, Tắt vẫn có (vẽ nhạt, nét đứt), Tết hết bảng ngày = rỗng. */
  segments: Segment[];
  /** Khoảng ngày dạng chữ: "01/12 → 06/01", "Cả năm, luôn bật", ... */
  rangeText: string;
  overlaps: LaneOverlap[];
};

function rangeTextOf(theme: AdminSeasonalTheme, window: SeasonWindow | null): string {
  if (theme.mode === "ON") return "Cả năm, luôn bật";
  const text = window
    ? `${formatMonthDay(window.start)} → ${formatMonthDay(window.end)}`
    : "Chưa có ngày Tết";
  return theme.mode === "OFF" ? `${text}, đang tắt` : text;
}

export function buildLanes(themes: readonly AdminSeasonalTheme[], now: Date): Lane[] {
  return themes.map((theme) => {
    const window = windowOf(theme, now);
    const segments =
      theme.mode === "ON" ? [{ from: 1, to: YEAR_DAYS }] : window ? segmentsOf(window) : [];
    const overlaps: LaneOverlap[] = [];
    for (const other of themes) {
      if (other === theme) continue;
      const common = overlapDays(theme, other, now);
      if (common) {
        overlaps.push({ withName: other.name, window: common, segments: segmentsOf(common) });
      }
    }
    return {
      id: theme.id,
      name: theme.name,
      mode: theme.mode,
      segments,
      rangeText: rangeTextOf(theme, window),
      overlaps,
    };
  });
}

/** Chữ mô tả một khoảng trùng, dùng cho tooltip và danh sách đọc được. */
export const overlapText = (overlap: LaneOverlap): string =>
  `Trùng với ${overlap.withName}: ${formatMonthDay(overlap.window.start)}–${formatMonthDay(overlap.window.end)}`;

export type ChipTone = "live" | "soon" | "off" | "yield" | "warn";
export type StatusChip = { label: string; tone: ChipTone };

const monthDayOfKey = (key: number): MonthDay => ({
  month: Math.floor(key / 100) % 100,
  day: key % 100,
});

/**
 * Trạng thái thật của chủ đề theo cấu hình ĐÃ LƯU và ngày giờ VN: đang hiện, nhường chủ đề khác (cùng đủ
 * điều kiện nhưng thua ưu tiên, BR-04), sắp bắt đầu, hoặc đã tắt.
 */
export function statusChipOf(
  theme: AdminSeasonalTheme,
  themes: readonly AdminSeasonalTheme[],
  now: Date,
): StatusChip {
  if (theme.mode === "OFF") return { label: "Đã tắt", tone: "off" };
  const winner = resolveSeason(now, themes);
  if (winner?.id === theme.id) return { label: "Đang hiện", tone: "live" };
  if (resolveSeason(now, [theme])?.id === theme.id) {
    const name = themes.find((t) => t.id === winner?.id)?.name;
    return { label: name ? `Nhường ${name}` : "Đang nhường", tone: "yield" };
  }
  if (isLunarConfig(theme)) {
    const entry = currentOrNextTet(now);
    if (!entry) return { label: "Hết bảng ngày Tết", tone: "warn" };
    return {
      label: `Bắt đầu ${formatMonthDay(monthDayOfKey(tetWindowOf(entry).start))}`,
      tone: "soon",
    };
  }
  return { label: `Bắt đầu ${formatMonthDay(theme.start)}`, tone: "soon" };
}

// Danh mục chủ đề theo mùa (seasonal-themes, ADR-0025).
//
// Danh mục nằm trong code; bảng `seasonal_themes` chỉ lưu phần Quản lý ghi đè (tối đa 1 dòng /
// chủ đề). Chưa có dòng = dùng giá trị mặc định ở đây.
//
// Thêm một chủ đề mới gồm 3 bước (TQ-4), thêm 1 bước nếu theo âm lịch (tet-theme mục 9):
//   1. Thêm một phần tử vào SEASONAL_THEME_CATALOG dưới đây (id chỉ gồm a-z và "-").
//      Chủ đề cố định ghi `defaults.start` / `end`; chủ đề âm lịch ghi `calendar: "LUNAR"` và
//      không có ngày (ngày tính ở web từ bảng ngày riêng, DB lưu NULL).
//   2. Web: thêm khối trong `web/src/app/globals.css` và file `web/public/themes/<id>.css`.
//   3. Web: thêm phần tử vào `SEASON_CATALOG_WEB` trong `web/src/lib/seasonal-theme.ts`.
// Không cần migration, không cần seed.

export type SeasonMode = "AUTO" | "ON" | "OFF";
export type SeasonScope = "TOGGLE" | "SITE" | "SITE_FX";
export type MonthDay = { month: number; day: number };

type ThemeBase = { id: string; name: string; priority: number };
export type FixedThemeDefinition = ThemeBase & {
  calendar?: undefined;
  defaults: { start: MonthDay; end: MonthDay; mode: SeasonMode; scope: SeasonScope };
};
export type LunarThemeDefinition = ThemeBase & {
  calendar: "LUNAR";
  defaults: { mode: SeasonMode; scope: SeasonScope };
};
export type SeasonalThemeDefinition = FixedThemeDefinition | LunarThemeDefinition;

export const SEASONAL_THEME_CATALOG: readonly SeasonalThemeDefinition[] = [
  {
    id: "tet",
    name: "Tết",
    priority: 0,
    calendar: "LUNAR",
    defaults: { mode: "AUTO", scope: "TOGGLE" },
  },
  {
    id: "noel",
    name: "Noel",
    priority: 1,
    defaults: {
      start: { month: 12, day: 1 },
      end: { month: 1, day: 6 },
      mode: "AUTO",
      scope: "TOGGLE",
    },
  },
];

// Khoảng hiện chủ đề tối đa (tính cả hai đầu), BR-03
export const SEASON_MAX_DAYS = 62;

// Số ngày trong từng tháng của năm thường (29/02 không có thật: BR-01)
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const isValidMonthDay = (month: number, day: number): boolean => {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= (DAYS_IN_MONTH[month - 1] ?? 0);
};

// Thứ tự ngày trong năm thường (1..365)
const dayOfYear = (value: MonthDay): number => {
  let total = 0;
  for (let m = 0; m < value.month - 1; m += 1) total += DAYS_IN_MONTH[m] ?? 0;
  return total + value.day;
};

// Độ dài khoảng, tính cả hai đầu; end < start = vắt qua năm mới (365 - s + e + 1).
// Giả định hai đầu đã hợp lệ (isValidMonthDay).
export const seasonLength = (start: MonthDay, end: MonthDay): number => {
  const s = dayOfYear(start);
  const e = dayOfYear(end);
  return e >= s ? e - s + 1 : 365 - s + e + 1;
};

export const findThemeDefinition = (themeId: string): SeasonalThemeDefinition | undefined =>
  SEASONAL_THEME_CATALOG.find((theme) => theme.id === themeId);

export const isLunarTheme = (
  theme: SeasonalThemeDefinition | undefined,
): theme is LunarThemeDefinition => theme?.calendar === "LUNAR";

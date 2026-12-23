import { z } from "zod";
import {
  DEFAULT_SEASONS,
  SEASON_CATALOG_WEB,
  SEASON_MAX_DAYS,
  formatMonthDay,
  isValidMonthDay,
  parseSeasonConfig,
  seasonLength,
  type MonthDay,
  type SeasonConfig,
  type SeasonId,
  type SeasonMode,
  type SeasonScope,
} from "@/lib/seasonal-theme";

// Dữ liệu và form của /admin/settings (design 4.3). Quy tắc kiểm ngày khớp updateSeasonalThemeSchema của
// API (parity): ngày có thật trong năm thường, độ dài 1–62 ngày tính cả hai đầu.

/** Phần tử của GET /api/admin/seasonal-themes (design 2.3). */
export type AdminSeasonalTheme = SeasonConfig & {
  name: string;
  /** Cấu hình mặc định của chủ đề (Tết không có ngày). */
  defaults: SeasonConfig;
  /** 0 = chưa có dòng trong DB (đang dùng mặc định). */
  version: number;
  updatedAt: string | null;
  updatedBy: { id: number; name: string } | null;
};

/**
 * Lọc danh sách từ API: bỏ phần tử mã chủ đề lạ (không có trong SEASON_CATALOG_WEB) hoặc sai dạng
 * (AC-04.3). Tên lấy từ API, thiếu thì dùng tên trong danh mục web.
 */
export function parseAdminThemes(raw: unknown): AdminSeasonalTheme[] {
  if (!Array.isArray(raw)) return [];
  const result: AdminSeasonalTheme[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const config = parseSeasonConfig(record);
    if (!config) continue;
    const entry = SEASON_CATALOG_WEB.find((e) => e.id === config.id);
    const defaults = parseSeasonConfig({
      ...(record.defaults as object),
      id: config.id,
      priority: config.priority,
    });
    const updatedBy = record.updatedBy as { id?: unknown; name?: unknown } | null;
    result.push({
      ...config,
      name: typeof record.name === "string" ? record.name : (entry?.name ?? config.id),
      defaults: defaults ?? DEFAULT_SEASONS.find((d) => d.id === config.id) ?? config,
      version: typeof record.version === "number" ? record.version : 0,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : null,
      updatedBy:
        updatedBy && typeof updatedBy.id === "number" && typeof updatedBy.name === "string"
          ? { id: updatedBy.id, name: updatedBy.name }
          : null,
    });
  }
  return result;
}

export const MODE_OPTIONS: readonly { value: SeasonMode; label: string; short?: string }[] = [
  { value: "AUTO", label: "Tự động theo lịch", short: "Tự động" },
  { value: "ON", label: "Luôn bật" },
  { value: "OFF", label: "Tắt" },
];

export const SCOPE_OPTIONS: readonly { value: SeasonScope; label: string; short?: string }[] = [
  { value: "TOGGLE", label: "Chỉ nút gạt" },
  { value: "SITE", label: "Cả trang" },
  { value: "SITE_FX", label: "Cả trang + hiệu ứng", short: "+ Hiệu ứng" },
];

/** Câu mô tả mức riêng của Tết (tet-theme BR-08); hiện dưới nhóm "Mức độ" cho mức đang chọn. */
export const TET_SCOPE_DESCRIPTIONS: Record<SeasonScope, string> = {
  TOGGLE: "Chỉ trang trí nút Sáng / Tối: cành mai, đèn lồng",
  SITE: "Thêm màu Tết, dê con, cành mai, câu đối, dấu triện trên vé ở trang khách, màn quét mã và trang hồ sơ, bảng giá câu đối, tiến trình đèn lồng và minh hoạ ở trang đặt sân, viền ô tìm sân, bông mai trên logo, đèn lồng dưới thanh điều hướng, chân trang và minh hoạ đầu trang khu làm việc",
  SITE_FX:
    "Gồm Cả trang, thêm chuyển cảnh trang chủ, dê con trao lì xì và cánh mai khi đặt sân / check-in thành công, cánh mai rơi khi xem ở giao diện Tối (trang khách), ô giờ kiểu bao lì xì mở nắp khi chọn. Người bật giảm chuyển động sẽ không thấy chuyển động.",
};

/** Câu mô tả mức đang chọn của một chủ đề, hoặc null nếu không có (Noel chỉ có câu cho mức thứ ba). */
export function scopeDescription(themeId: SeasonId, scope: SeasonScope): string | null {
  if (themeId === "tet") return TET_SCOPE_DESCRIPTIONS[scope];
  return scope === "SITE_FX" ? SCOPE_FX_DESCRIPTION : null;
}

/** Mô tả hiện khi chọn mức thứ ba (AC-01.9). */
export const SCOPE_FX_DESCRIPTION =
  "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi khi xem ở giao diện Tối (trang khách), chuyển cảnh trang chủ, ô giờ hộp quà, mở quà và pháo giấy khi đặt sân thành công. Người bật giảm chuyển động sẽ không thấy chuyển động.";

export const DATE_ERROR = "Ngày không hợp lệ";
export const RANGE_ERROR = `Khoảng hiện chủ đề tối đa ${SEASON_MAX_DAYS} ngày`;

/** "15/12" hoặc "5/1" → { month, day }; sai dạng hoặc ngày không có thật → null. */
export function parseDayMonth(text: string): MonthDay | null {
  const match = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(text);
  if (!match) return null;
  const value = { month: Number(match[2]), day: Number(match[1]) };
  return isValidMonthDay(value) ? value : null;
}

export const FORM_FIELDS = ["mode", "scope", "start", "end"] as const;
export type FormField = (typeof FORM_FIELDS)[number];

export type ThemeFormValues = {
  mode: SeasonMode;
  scope: SeasonScope;
  /** `dd/MM` */
  start: string;
  /** `dd/MM` */
  end: string;
};

export const themeFormSchema = z
  .object({
    mode: z.enum(["AUTO", "ON", "OFF"], "Chế độ không hợp lệ"),
    scope: z.enum(["TOGGLE", "SITE", "SITE_FX"], "Mức độ không hợp lệ"),
    start: z.string(),
    end: z.string(),
  })
  .superRefine((value, ctx) => {
    const start = parseDayMonth(value.start);
    const end = parseDayMonth(value.end);
    if (!start) ctx.addIssue({ code: "custom", path: ["start"], message: DATE_ERROR });
    if (!end) ctx.addIssue({ code: "custom", path: ["end"], message: DATE_ERROR });
    if (start && end && seasonLength(start, end) > SEASON_MAX_DAYS) {
      ctx.addIssue({ code: "custom", path: ["end"], message: RANGE_ERROR });
    }
  });

/** Form của chủ đề âm lịch (Tết): chỉ chế độ và mức độ, không có ngày (AC-01.6). */
export const lunarFormSchema = z.object({
  mode: z.enum(["AUTO", "ON", "OFF"], "Chế độ không hợp lệ"),
  scope: z.enum(["TOGGLE", "SITE", "SITE_FX"], "Mức độ không hợp lệ"),
  start: z.string(),
  end: z.string(),
});

export const formSchemaFor = (theme: Pick<SeasonConfig, "calendar">) =>
  theme.calendar === "LUNAR" ? lunarFormSchema : themeFormSchema;

export const toFormValues = (source: SeasonConfig): ThemeFormValues => ({
  mode: source.mode,
  scope: source.scope,
  start: source.calendar === "LUNAR" ? "" : formatMonthDay(source.start),
  end: source.calendar === "LUNAR" ? "" : formatMonthDay(source.end),
});

/** Body của PUT (đã qua form schema nên ngày hợp lệ). Chủ đề âm lịch KHÔNG gửi ngày (API trả 400 nếu có). */
export function toSaveBody(values: ThemeFormValues, version: number, calendar?: "LUNAR") {
  if (calendar === "LUNAR") return { mode: values.mode, scope: values.scope, version };
  const start = parseDayMonth(values.start);
  const end = parseDayMonth(values.end);
  if (!start || !end) throw new Error("Ngày không hợp lệ");
  return { mode: values.mode, scope: values.scope, start, end, version };
}

/** Cấu hình từ giá trị form (dùng cho dòng trạng thái), hoặc null khi ngày chưa hợp lệ. */
export function configFromForm(
  theme: Pick<SeasonConfig, "id" | "priority" | "calendar">,
  values: ThemeFormValues,
): SeasonConfig | null {
  if (theme.calendar === "LUNAR") {
    return {
      id: theme.id,
      priority: theme.priority,
      mode: values.mode,
      scope: values.scope,
      calendar: "LUNAR",
    };
  }
  const start = parseDayMonth(values.start);
  const end = parseDayMonth(values.end);
  if (!start || !end) return null;
  return {
    id: theme.id,
    priority: theme.priority,
    mode: values.mode,
    scope: values.scope,
    start,
    end,
  };
}

import { z } from "zod";
import {
  SEASON_CATALOG_WEB,
  SEASON_MAX_DAYS,
  isValidMonthDay,
  parseSeasonConfig,
  seasonLength,
  type MonthDay,
  type SeasonConfig,
  type SeasonMode,
  type SeasonScope,
} from "@/lib/seasonal-theme";

// Dữ liệu và form của /admin/settings (design 4.3). Quy tắc kiểm ngày khớp updateSeasonalThemeSchema của
// API (parity): ngày có thật trong năm thường, độ dài 1–62 ngày tính cả hai đầu.

/** Phần tử của GET /api/admin/seasonal-themes (design 2.3). */
export type AdminSeasonalTheme = SeasonConfig & {
  name: string;
  defaults: Pick<SeasonConfig, "start" | "end" | "mode" | "scope">;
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
      priority: 1,
    });
    const updatedBy = record.updatedBy as { id?: unknown; name?: unknown } | null;
    result.push({
      ...config,
      name: typeof record.name === "string" ? record.name : (entry?.name ?? config.id),
      defaults: defaults ?? { ...entry!.defaults },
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

export const MODE_OPTIONS: readonly { value: SeasonMode; label: string }[] = [
  { value: "AUTO", label: "Tự động theo lịch" },
  { value: "ON", label: "Luôn bật" },
  { value: "OFF", label: "Tắt" },
];

export const SCOPE_OPTIONS: readonly { value: SeasonScope; label: string }[] = [
  { value: "TOGGLE", label: "Chỉ nút gạt" },
  { value: "SITE", label: "Cả trang" },
  { value: "SITE_FX", label: "Cả trang + hiệu ứng" },
];

/** Mô tả hiện khi chọn mức thứ ba (AC-01.9). */
export const SCOPE_FX_DESCRIPTION =
  "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi toàn trang khi xem ở chế độ Tối (trang khách) và pháo giấy khi đặt sân thành công. Chế độ Sáng hoặc người bật giảm chuyển động sẽ không thấy tuyết";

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

const pad2 = (n: number) => String(n).padStart(2, "0");
const dayMonthText = ({ month, day }: MonthDay) => `${pad2(day)}/${pad2(month)}`;

export const toFormValues = (
  source: Pick<SeasonConfig, "mode" | "scope" | "start" | "end">,
): ThemeFormValues => ({
  mode: source.mode,
  scope: source.scope,
  start: dayMonthText(source.start),
  end: dayMonthText(source.end),
});

/** Body của PUT (đã qua themeFormSchema nên ngày hợp lệ). */
export function toSaveBody(values: ThemeFormValues, version: number) {
  return {
    mode: values.mode,
    scope: values.scope,
    start: parseDayMonth(values.start)!,
    end: parseDayMonth(values.end)!,
    version,
  };
}

/** Cấu hình từ giá trị form (dùng cho dòng trạng thái), hoặc null khi ngày chưa hợp lệ. */
export function configFromForm(
  theme: Pick<SeasonConfig, "id" | "priority">,
  values: ThemeFormValues,
): SeasonConfig | null {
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

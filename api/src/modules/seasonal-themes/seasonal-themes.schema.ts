import { z } from "zod";
import { SEASON_MAX_DAYS, isValidMonthDay, seasonLength } from "./seasonal-themes.catalog";

// Mã chủ đề: chỉ a-z và "-" (BR-01)
export const themeIdParamSchema = z.object({
  themeId: z.string().regex(/^[a-z-]{1,32}$/, "Mã chủ đề không hợp lệ"),
});
export type ThemeIdParam = z.infer<typeof themeIdParamSchema>;

const monthDaySchema = z.strictObject({
  month: z
    .number("Ngày không hợp lệ")
    .int("Ngày không hợp lệ")
    .min(1, "Ngày không hợp lệ")
    .max(12, "Ngày không hợp lệ"),
  day: z
    .number("Ngày không hợp lệ")
    .int("Ngày không hợp lệ")
    .min(1, "Ngày không hợp lệ")
    .max(31, "Ngày không hợp lệ"),
});

const modeSchema = z.enum(["AUTO", "ON", "OFF"], "Chế độ không hợp lệ");
const scopeSchema = z.enum(["TOGGLE", "SITE", "SITE_FX"], "Mức độ không hợp lệ");
const versionSchema = z
  .number("Phiên bản không hợp lệ")
  .int("Phiên bản không hợp lệ")
  .min(0, "Phiên bản không hợp lệ")
  .max(2_147_483_647, "Phiên bản không hợp lệ");

export const LUNAR_NO_DATE_MESSAGE = "Chủ đề Tết tính ngày theo âm lịch, không chỉnh được ngày";

// Chủ đề âm lịch (calendar "LUNAR"): chỉ chế độ + mức độ. Gửi kèm start / end → 400 theo trường
// (không âm thầm bỏ qua, AC-01.6).
export const updateLunarThemeSchema = z
  .strictObject({
    mode: modeSchema,
    scope: scopeSchema,
    start: z.unknown().optional(),
    end: z.unknown().optional(),
    version: versionSchema,
  })
  .superRefine((value, ctx) => {
    for (const field of ["start", "end"] as const) {
      if (value[field] !== undefined) {
        ctx.addIssue({ code: "custom", path: [field], message: LUNAR_NO_DATE_MESSAGE });
      }
    }
  })
  .transform(({ mode, scope, version }) => ({ mode, scope, version }));

export type UpdateLunarThemeInput = z.infer<typeof updateLunarThemeSchema>;

export const updateSeasonalThemeSchema = z
  .strictObject({
    mode: modeSchema,
    scope: scopeSchema,
    start: monthDaySchema,
    end: monthDaySchema,
    version: versionSchema,
  })
  .superRefine((value, ctx) => {
    const startOk = isValidMonthDay(value.start.month, value.start.day);
    const endOk = isValidMonthDay(value.end.month, value.end.day);
    if (!startOk) ctx.addIssue({ code: "custom", path: ["start"], message: "Ngày không hợp lệ" });
    if (!endOk) ctx.addIssue({ code: "custom", path: ["end"], message: "Ngày không hợp lệ" });
    if (!startOk || !endOk) return;
    if (seasonLength(value.start, value.end) > SEASON_MAX_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: `Khoảng hiện chủ đề tối đa ${SEASON_MAX_DAYS} ngày`,
      });
    }
  });
export type UpdateSeasonalThemeInput = z.infer<typeof updateSeasonalThemeSchema>;

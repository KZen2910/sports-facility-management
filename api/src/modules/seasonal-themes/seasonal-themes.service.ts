import { Prisma } from "../../generated/prisma/client";
import type { SeasonalTheme } from "../../generated/prisma/client";
import { seasonalThemeChanged, seasonalThemeNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import {
  type MonthDay,
  SEASONAL_THEME_CATALOG,
  type SeasonMode,
  type SeasonScope,
  type SeasonalThemeDefinition,
  findThemeDefinition,
  isLunarTheme,
} from "./seasonal-themes.catalog";
import type { UpdateLunarThemeInput, UpdateSeasonalThemeInput } from "./seasonal-themes.schema";

type PublicBase = { id: string; mode: SeasonMode; scope: SeasonScope; priority: number };
// Chủ đề cố định có start / end; chủ đề âm lịch có `calendar: "LUNAR"` và không có ngày.
export type PublicSeasonalTheme =
  | (PublicBase & { start: MonthDay; end: MonthDay; calendar?: undefined })
  | (PublicBase & { calendar: "LUNAR"; start?: undefined; end?: undefined });
export type AdminSeasonalTheme = PublicSeasonalTheme & {
  name: string;
  defaults: SeasonalThemeDefinition["defaults"];
  version: number; // 0 = chưa có dòng trong DB (đang dùng mặc định)
  updatedAt: string | null;
  updatedBy: { id: number; name: string } | null;
};

type ThemeRow = SeasonalTheme & { updatedBy: { id: number; name: string } | null };

// Dòng DB có đủ 4 cột ngày (chủ đề cố định); chủ đề âm lịch ghi NULL cả 4 nên không qua được guard này.
type DatedRow = SeasonalTheme & {
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
};
const rowHasDates = (row: SeasonalTheme | undefined): row is DatedRow =>
  row !== undefined &&
  row.startMonth !== null &&
  row.startDay !== null &&
  row.endMonth !== null &&
  row.endDay !== null;

const sorted = (): SeasonalThemeDefinition[] =>
  [...SEASONAL_THEME_CATALOG].sort((a, b) => a.priority - b.priority);

const toPublic = (
  def: SeasonalThemeDefinition,
  row: SeasonalTheme | undefined,
): PublicSeasonalTheme => {
  const base: PublicBase = {
    id: def.id,
    mode: row?.mode ?? def.defaults.mode,
    scope: row?.scope ?? def.defaults.scope,
    priority: def.priority,
  };
  if (isLunarTheme(def)) return { ...base, calendar: "LUNAR" };
  // Dòng cố định thiếu ngày (sửa tay trong DB) → dùng mặc định danh mục
  return rowHasDates(row)
    ? {
        ...base,
        start: { month: row.startMonth, day: row.startDay },
        end: { month: row.endMonth, day: row.endDay },
      }
    : { ...base, start: def.defaults.start, end: def.defaults.end };
};

const toAdmin = (def: SeasonalThemeDefinition, row: ThemeRow | undefined): AdminSeasonalTheme => ({
  ...toPublic(def, row),
  name: def.name,
  defaults: def.defaults,
  version: row?.version ?? 0,
  updatedAt: row ? row.updatedAt.toISOString() : null,
  updatedBy: row?.updatedBy ? { id: row.updatedBy.id, name: row.updatedBy.name } : null,
});

// Dòng DB có theme_id không còn trong danh mục bị bỏ qua (AC-04.3)
export const listPublic = async (): Promise<{ themes: PublicSeasonalTheme[] }> => {
  const rows = await prisma.seasonalTheme.findMany();
  const byId = new Map(rows.map((row) => [row.themeId, row]));
  return { themes: sorted().map((def) => toPublic(def, byId.get(def.id))) };
};

export const listAdmin = async (): Promise<{ themes: AdminSeasonalTheme[] }> => {
  const rows = await prisma.seasonalTheme.findMany({
    include: { updatedBy: { select: { id: true, name: true } } },
  });
  const byId = new Map(rows.map((row) => [row.themeId, row]));
  return { themes: sorted().map((def) => toAdmin(def, byId.get(def.id))) };
};

// Khoá lạc quan bằng `version`, mỗi nhánh một câu ghi có điều kiện (ADR-0009).
export const updateTheme = async (
  themeId: string,
  body: UpdateSeasonalThemeInput | UpdateLunarThemeInput,
  userId: number,
): Promise<{ theme: AdminSeasonalTheme }> => {
  const def = findThemeDefinition(themeId);
  if (!def) throw seasonalThemeNotFound();

  // Chủ đề âm lịch ghi NULL cả 4 cột ngày; chủ đề cố định ghi đủ ngày từ body. Chủ đề cố định mà body
  // thiếu ngày là lỗi lập trình (route đã chọn sai schema): ném lỗi (500), không âm thầm ghi NULL.
  let dates: {
    startMonth: number | null;
    startDay: number | null;
    endMonth: number | null;
    endDay: number | null;
  };
  if (isLunarTheme(def)) {
    dates = { startMonth: null, startDay: null, endMonth: null, endDay: null };
  } else if ("start" in body && "end" in body) {
    dates = {
      startMonth: body.start.month,
      startDay: body.start.day,
      endMonth: body.end.month,
      endDay: body.end.day,
    };
  } else {
    throw new Error(`Chủ đề cố định "${themeId}" thiếu start / end trong body`);
  }
  const fields = { mode: body.mode, scope: body.scope, ...dates, updatedById: userId };

  // Ghi và đọc lại trong MỘT transaction: dòng vừa ghi đang bị khoá tới lúc commit nên bản đọc lại
  // chắc chắn là của chính request này (không lẫn version / dữ liệu của người sửa sau).
  const row = await prisma.$transaction(async (tx) => {
    if (body.version === 0) {
      try {
        await tx.seasonalTheme.create({ data: { themeId, ...fields, version: 1 } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw seasonalThemeChanged();
        }
        throw error;
      }
    } else {
      const { count } = await tx.seasonalTheme.updateMany({
        where: { themeId, version: body.version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (count === 0) throw seasonalThemeChanged();
    }
    return tx.seasonalTheme.findUnique({
      where: { themeId },
      include: { updatedBy: { select: { id: true, name: true } } },
    });
  });
  return { theme: toAdmin(def, row ?? undefined) };
};

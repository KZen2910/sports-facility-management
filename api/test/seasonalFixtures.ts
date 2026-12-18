import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

// Tiện ích cho test seasonal-themes (test-cases nhóm 1..3). Dữ liệu mặc định của Noel: 01/12 → 06/01.

export type PutBody = Record<string, unknown>;

export const noelBody = (over: PutBody = {}): PutBody => ({
  mode: "AUTO",
  scope: "SITE",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 10 },
  version: 0,
  ...over,
});

export const tetBody = (over: PutBody = {}): PutBody => ({
  mode: "AUTO",
  scope: "SITE_FX",
  version: 0,
  ...over,
});

// Tìm chủ đề theo id (danh sách có nhiều chủ đề, không so cả mảng: TQ-1)
export type ThemeJson = Record<string, unknown> & {
  id: string;
  mode?: string;
  scope?: string;
  version?: number;
  updatedAt?: string | null;
  updatedBy?: { id: number; name: string } | null;
};

export const themeById = (
  res: { body: { data: { themes: ThemeJson[] } } },
  id: string,
): ThemeJson => {
  const theme = res.body.data.themes.find((t) => t.id === id);
  if (!theme) throw new Error(`Không có chủ đề ${id} trong response`);
  return theme;
};

export const md = (month: number, day: number) => ({ month, day });

export const putTheme = (cookie: string | null, themeId: string, body: unknown) => {
  const req = request(app).put(`/api/admin/seasonal-themes/${themeId}`);
  return (cookie ? req.set("Cookie", cookie) : req).send(body as object);
};

export const getAdmin = (cookie: string | null) => {
  const req = request(app).get("/api/admin/seasonal-themes");
  return cookie ? req.set("Cookie", cookie) : req;
};

export const getPublic = (cookie?: string) => {
  const req = request(app).get("/api/seasonal-themes");
  return cookie ? req.set("Cookie", cookie) : req;
};

export const clearThemes = () => prisma.seasonalTheme.deleteMany();

export const themeRows = () => prisma.seasonalTheme.findMany({ orderBy: { themeId: "asc" } });

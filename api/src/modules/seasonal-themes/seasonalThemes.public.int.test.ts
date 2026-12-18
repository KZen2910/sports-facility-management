import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  clearThemes,
  getPublic,
  md,
  noelBody,
  putTheme,
  themeById,
  tetBody,
} from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// GET /api/seasonal-themes (test-cases nhóm 1: TC-293..TC-299)

let admin = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  await clearThemes();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
});

beforeEach(clearThemes);

afterAll(async () => {
  try {
    await clearThemes();
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const NOEL_DEFAULT = {
  id: "noel",
  mode: "AUTO",
  scope: "TOGGLE",
  start: md(12, 1),
  end: md(1, 6),
  priority: 1,
};

describe("GET /api/seasonal-themes", () => {
  it("TC-293: chưa có dòng → Noel mặc định, không cần đăng nhập", async () => {
    const res = await getPublic();
    expect(res.status).toBe(200);
    expect(res.body.data.themes).toHaveLength(2);
    expect(themeById(res, "noel")).toEqual(NOEL_DEFAULT);
  });

  it("TC-294: chỉ có id, mode, scope, start, end, priority (không lộ version, người sửa)", async () => {
    expect((await putTheme(admin, "noel", noelBody({ scope: "SITE_FX" }))).status).toBe(200);
    const res = await getPublic();
    const theme = themeById(res, "noel");
    expect(Object.keys(theme).sort()).toEqual(["end", "id", "mode", "priority", "scope", "start"]);
    expect(theme).toEqual({ ...NOEL_DEFAULT, scope: "SITE_FX", end: md(1, 10) });
    expect(res.text).not.toMatch(/name|version|updatedBy|updatedAt|createdAt|updatedById/);
  });

  it("TC-295: Cache-Control public, max-age=60 và không Set-Cookie", async () => {
    const res = await getPublic();
    expect(res.get("Cache-Control")).toBe("public, max-age=60");
    expect(res.get("Set-Cookie")).toBeUndefined();
  });

  it("TC-296: có / không cookie đăng nhập → response giống hệt nhau", async () => {
    const anon = await getPublic();
    const withCookie = await getPublic(admin);
    expect(withCookie.status).toBe(200);
    expect(withCookie.text).toBe(anon.text);
    expect(withCookie.get("Cache-Control")).toBe(anon.get("Cache-Control"));
  });

  it("TC-297: chủ đề OFF vẫn có trong danh sách", async () => {
    expect((await putTheme(admin, "noel", noelBody({ mode: "OFF" }))).status).toBe(200);
    const res = await getPublic();
    expect(res.body.data.themes).toHaveLength(2);
    expect(themeById(res, "noel").mode).toBe("OFF");
  });

  it("TC-298: dòng có theme_id ngoài danh mục bị bỏ qua, không 500", async () => {
    await prisma.seasonalTheme.create({
      data: { themeId: "tet-cu", startMonth: 1, startDay: 1, endMonth: 1, endDay: 5 },
    });
    const res = await getPublic();
    expect(res.status).toBe(200);
    expect(res.body.data.themes.map((t: { id: string }) => t.id)).toEqual(["tet", "noel"]);
  });

  it("TC-299: lưu SITE_FX rồi GET công khai trả SITE_FX", async () => {
    expect((await putTheme(admin, "noel", noelBody({ scope: "SITE_FX" }))).status).toBe(200);
    const res = await getPublic();
    expect(themeById(res, "noel").scope).toBe("SITE_FX");
  });

  it("TC-1505: tet công khai có calendar LUNAR, không start / end; Noel giữ start / end", async () => {
    const res = await getPublic();
    expect(res.status).toBe(200);
    const tet = themeById(res, "tet");
    expect(tet).toEqual({
      id: "tet",
      mode: "AUTO",
      scope: "TOGGLE",
      priority: 0,
      calendar: "LUNAR",
    });
    expect(tet).not.toHaveProperty("start");
    expect(tet).not.toHaveProperty("end");
    expect(themeById(res, "noel")).not.toHaveProperty("calendar");
  });

  it("TC-1508: lưu tet SITE_FX rồi GET công khai phản ánh scope mới", async () => {
    expect((await putTheme(admin, "tet", tetBody())).status).toBe(200);
    const tet = themeById(await getPublic(), "tet");
    expect(tet).toEqual({
      id: "tet",
      mode: "AUTO",
      scope: "SITE_FX",
      priority: 0,
      calendar: "LUNAR",
    });
  });

  it("TC-1522: dòng Noel bị NULL ngày trong DB → trả mặc định danh mục, không 500", async () => {
    await prisma.seasonalTheme.create({
      data: {
        themeId: "noel",
        scope: "SITE",
        startMonth: null,
        startDay: null,
        endMonth: null,
        endDay: null,
      },
    });
    const res = await getPublic();
    expect(res.status).toBe(200);
    expect(themeById(res, "noel")).toEqual({ ...NOEL_DEFAULT, scope: "SITE" });
  });

  it("TC-1523: dòng tet có ngày rác trong DB → bỏ qua ngày, không có start / end", async () => {
    await prisma.seasonalTheme.create({
      data: { themeId: "tet", startMonth: 7, startDay: 7, endMonth: 8, endDay: 8 },
    });
    const tet = themeById(await getPublic(), "tet");
    expect(tet).toEqual({
      id: "tet",
      mode: "AUTO",
      scope: "TOGGLE",
      priority: 0,
      calendar: "LUNAR",
    });
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import { clearThemes, noelBody, putTheme, themeRows } from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// TC-452: migration seasonal_themes (khoá chính, enum scope, FK ON DELETE SET NULL, không seed)

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  await clearThemes();
});

afterAll(async () => {
  try {
    await clearThemes();
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-452: bảng seasonal_themes", () => {
  it("khoá chính theme_id; scope là enum 3 giá trị; FK updated_by_id ON DELETE SET NULL", async () => {
    const pk = await prisma.$queryRaw<Array<{ col: string }>>`
      SELECT COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'seasonal_themes'
        AND CONSTRAINT_NAME = 'PRIMARY'`;
    expect(pk.map((r) => r.col)).toEqual(["theme_id"]);

    const scope = await prisma.$queryRaw<Array<{ type: string }>>`
      SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'seasonal_themes' AND COLUMN_NAME = 'scope'`;
    expect(scope[0]?.type).toBe("enum('TOGGLE','SITE','SITE_FX')");

    const fk = await prisma.$queryRaw<Array<{ rule: string; ref: string }>>`
      SELECT DELETE_RULE AS \`rule\`, REFERENCED_TABLE_NAME AS ref
      FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'seasonal_themes'`;
    expect(fk).toEqual([{ rule: "SET NULL", ref: "users" }]);
  });

  it("không có dòng được seed sẵn", async () => {
    expect(await themeRows()).toEqual([]);
  });

  it("xoá người sửa → updated_by_id thành NULL, dòng chủ đề còn nguyên", async () => {
    const editor = await createUser({ role: Role.ADMIN });
    expect((await putTheme(await cookieFor(editor), "noel", noelBody())).status).toBe(200);
    expect((await themeRows())[0]?.updatedById).toBe(editor.id);

    await prisma.user.delete({ where: { id: editor.id } });
    const rows = await themeRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.themeId).toBe("noel");
    expect(rows[0]?.updatedById).toBeNull();
  });
});

describe("TC-1521: migration seasonal_theme_lunar_window", () => {
  it("4 cột ngày cho phép NULL; cột version và FK không đổi; chèn dòng tet NULL được", async () => {
    const cols = await prisma.$queryRaw<Array<{ name: string; nullable: string }>>`
      SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'seasonal_themes'
        AND COLUMN_NAME IN ('start_month','start_day','end_month','end_day','version')`;
    const byName = Object.fromEntries(cols.map((c) => [c.name, c.nullable]));
    expect(byName).toEqual({
      start_month: "YES",
      start_day: "YES",
      end_month: "YES",
      end_day: "YES",
      version: "NO",
    });
    // TC-452 phía trên để lại dòng noel; xoá để test này không phụ thuộc thứ tự chạy.
    await clearThemes();
    await prisma.seasonalTheme.create({
      data: { themeId: "noel", startMonth: 12, startDay: 1, endMonth: 1, endDay: 6 },
    });
    await prisma.seasonalTheme.create({ data: { themeId: "tet" } });
    const rows = await themeRows();
    expect(rows.map((r) => [r.themeId, r.startMonth, r.endDay])).toEqual([
      ["noel", 12, 6],
      ["tet", null, null],
    ]);
  });
});

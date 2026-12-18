import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  clearThemes,
  noelBody,
  putTheme,
  tetBody,
  themeRows,
} from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// Đồng thời (ADR-0009): TC-324, TC-325. Mỗi ca lặp ROUNDS vòng; 500 ở bất kỳ vòng nào = Fail.

const ROUNDS = 20;
let a = "";
let b = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  await clearThemes();
  a = await cookieFor(await createUser({ role: Role.ADMIN }));
  b = await cookieFor(await createUser({ role: Role.ADMIN }));
});

afterAll(async () => {
  try {
    await clearThemes();
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("PUT /api/admin/seasonal-themes/noel đồng thời", () => {
  it("TC-324: 2 PUT cùng version 1 → đúng 1 thành công, 1 là 409, version cuối = 2", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await clearThemes();
      await prisma.seasonalTheme.create({
        data: { themeId: "noel", startMonth: 12, startDay: 1, endMonth: 1, endDay: 6 },
      });
      const results = await Promise.all([
        putTheme(a, "noel", noelBody({ version: 1, scope: "SITE" })),
        putTheme(b, "noel", noelBody({ version: 1, scope: "SITE_FX" })),
      ]);
      expect(results.map((r) => r.status).sort(), `vòng ${round}`).toEqual([200, 409]);
      const loser = results.find((r) => r.status === 409);
      expect(loser?.body.error.code).toBe("SEASONAL_THEME_CHANGED");
      const rows = await themeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.version).toBe(2);
    }
  });

  it("TC-325: chưa có dòng, 2 PUT version 0 → đúng 1 thành công, 1 là 409 (P2002), bảng 1 dòng", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await clearThemes();
      const results = await Promise.all([
        putTheme(a, "noel", noelBody({ version: 0, scope: "SITE" })),
        putTheme(b, "noel", noelBody({ version: 0, scope: "SITE_FX" })),
      ]);
      expect(results.map((r) => r.status).sort(), `vòng ${round}`).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe("SEASONAL_THEME_CHANGED");
      const rows = await themeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.version).toBe(1);
    }
  });

  it("TC-1513: tet, 2 PUT cùng version 1 → đúng 1 thành công, 1 là 409, version tăng đúng 1", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await clearThemes();
      await prisma.seasonalTheme.create({ data: { themeId: "tet" } });
      const results = await Promise.all([
        putTheme(a, "tet", tetBody({ version: 1, scope: "SITE" })),
        putTheme(b, "tet", tetBody({ version: 1, scope: "SITE_FX" })),
      ]);
      expect(results.map((r) => r.status).sort(), `vòng ${round}`).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe("SEASONAL_THEME_CHANGED");
      expect((await themeRows())[0]?.version).toBe(2);
    }
  });

  it("TC-1514: tet chưa có dòng, 2 PUT version 0 → 1 thành công, 1 là 409, không có 500", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await clearThemes();
      const results = await Promise.all([
        putTheme(a, "tet", tetBody({ version: 0, scope: "SITE" })),
        putTheme(b, "tet", tetBody({ version: 0, scope: "SITE_FX" })),
      ]);
      expect(results.map((r) => r.status).sort(), `vòng ${round}`).toEqual([200, 409]);
      const rows = await themeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.version).toBe(1);
    }
  });
});

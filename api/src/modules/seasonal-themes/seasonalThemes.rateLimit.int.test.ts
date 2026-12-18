import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createUser, ensureTestDatabase } from "../../../test/db";
import { clearThemes, noelBody, tetBody, themeRows } from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";
import { createSeasonalWriteLimiter } from "./seasonal-themes.rateLimit";
import { createSeasonalThemeRouters } from "./seasonal-themes.routes";

// Bộ đếm ghi của PUT chủ đề theo mùa (bảo mật T-2): đếm mọi kết quả, theo tài khoản.

let a = "";
let b = "";

const appWith = (limit: number) => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    "/api/admin/seasonal-themes",
    createSeasonalThemeRouters({
      demoReadonlyEmails: [],
      writeLimiter: createSeasonalWriteLimiter(limit),
    }).admin,
  );
  app.use(errorHandler);
  return app;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  a = await cookieFor(await createUser({ role: Role.ADMIN }));
  b = await cookieFor(await createUser({ role: Role.ADMIN }));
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

describe("PUT chủ đề theo mùa: rate limit ghi", () => {
  it("3 lượt (200, 400, 404) rồi lượt 4 → 429, không ghi; GET không đếm; QL2 riêng", async () => {
    const app = appWith(3);
    const put = (cookie: string, id: string, body: object) =>
      request(app).put(`/api/admin/seasonal-themes/${id}`).set("Cookie", cookie).send(body);
    expect((await put(a, "noel", noelBody())).status).toBe(200);
    expect((await put(a, "noel", { bad: 1 })).status).toBe(400);
    expect((await put(a, "xmas", noelBody())).status).toBe(404);
    await request(app).get("/api/admin/seasonal-themes").set("Cookie", a);
    const blocked = await put(a, "noel", noelBody({ version: 1, scope: "SITE_FX" }));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect((await themeRows())[0]).toMatchObject({ scope: "SITE", version: 1 });
    expect((await put(b, "noel", noelBody({ version: 1, scope: "SITE_FX" }))).status).toBe(200);
  });

  it("TC-1518: PUT tet cũng bị đếm; vượt hạn mức → 429 TOO_MANY_REQUESTS", async () => {
    const app = appWith(2);
    const put = (body: object) =>
      request(app).put("/api/admin/seasonal-themes/tet").set("Cookie", a).send(body);
    expect((await put(tetBody())).status).toBe(200);
    expect((await put({ ...tetBody(), start: { month: 1, day: 1 } })).status).toBe(400);
    const blocked = await put(tetBody({ version: 1 }));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
  });
});

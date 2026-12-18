import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  clearThemes,
  getAdmin,
  md,
  noelBody,
  putTheme,
  themeById,
} from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// GET /api/admin/seasonal-themes (test-cases nhóm 2: TC-301..TC-306)

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let admin = "";
let adminUser: { id: number; name: string; role: Role };
let customer = "";
let staff = "";
let demo = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  await clearThemes();
  const a = await createUser({ role: Role.ADMIN });
  adminUser = a;
  admin = await cookieFor(a);
  customer = await cookieFor(await createUser({ role: Role.CUSTOMER }));
  staff = await cookieFor(await createUser({ role: Role.STAFF }));
  demo = await cookieFor(await createUser({ role: Role.ADMIN, email: DEMO_ADMIN }));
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

describe("GET /api/admin/seasonal-themes", () => {
  it("TC-301: chưa đăng nhập → 401 UNAUTHORIZED", async () => {
    const res = await getAdmin(null);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("TC-302: khách và nhân viên → 403 FORBIDDEN, không có dữ liệu cấu hình", async () => {
    for (const cookie of [customer, staff]) {
      const res = await getAdmin(cookie);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
      });
    }
  });

  it("TC-303: chưa có dòng → version 0, updatedAt / updatedBy null, kèm tên và mặc định", async () => {
    const res = await getAdmin(admin);
    expect(res.status).toBe(200);
    expect(res.body.data.themes).toHaveLength(2);
    expect(themeById(res, "noel")).toEqual({
      id: "noel",
      name: "Noel",
      mode: "AUTO",
      scope: "TOGGLE",
      start: md(12, 1),
      end: md(1, 6),
      priority: 1,
      defaults: { start: md(12, 1), end: md(1, 6), mode: "AUTO", scope: "TOGGLE" },
      version: 0,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it("TC-1506: tet chưa có dòng → mặc định AUTO / TOGGLE, version 0, defaults không có ngày", async () => {
    const res = await getAdmin(admin);
    expect(themeById(res, "tet")).toEqual({
      id: "tet",
      name: "Tết",
      mode: "AUTO",
      scope: "TOGGLE",
      priority: 0,
      calendar: "LUNAR",
      defaults: { mode: "AUTO", scope: "TOGGLE" },
      version: 0,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it("TC-304: sau PUT đầu → version 1, updatedAt ISO UTC, updatedBy chỉ { id, name }", async () => {
    expect((await putTheme(admin, "noel", noelBody())).status).toBe(200);
    const theme = themeById(await getAdmin(admin), "noel");
    expect(theme.version).toBe(1);
    expect(theme.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(theme.updatedBy).toEqual({ id: adminUser.id, name: adminUser.name });
  });

  it("TC-305: Quản lý demo xem được (200)", async () => {
    expect((await getAdmin(demo)).status).toBe(200);
  });

  it("TC-306: no-store ở mọi response, route lạ → 404 JSON", async () => {
    for (const res of [
      await getAdmin(null),
      await getAdmin(customer),
      await getAdmin(admin),
      await putTheme(admin, "noel", { bad: 1 }),
      await putTheme(admin, "xmas", noelBody()),
    ]) {
      expect(res.get("Cache-Control")).toBe("no-store");
    }
    for (const path of ["/x/y", "/noel"]) {
      const res = await request(app).get(`/api/admin/seasonal-themes${path}`).set("Cookie", admin);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
      expect(res.get("Cache-Control")).toBe("no-store");
    }
  });
});

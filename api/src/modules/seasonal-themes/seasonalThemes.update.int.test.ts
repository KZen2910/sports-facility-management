import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  clearThemes,
  getAdmin,
  getPublic,
  md,
  noelBody,
  putTheme,
  tetBody,
  themeById,
  themeRows,
} from "../../../test/seasonalFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// PUT /api/admin/seasonal-themes/:themeId (test-cases nhóm 3: TC-307..TC-316, TC-318..TC-323, TC-326)

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let admin = "";
let admin2 = "";
let adminUser: { id: number; name: string; role: Role };
let customer = "";
let staff = "";
let demo = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  await clearThemes();
  adminUser = await createUser({ role: Role.ADMIN });
  admin = await cookieFor(adminUser);
  admin2 = await cookieFor(await createUser({ role: Role.ADMIN }));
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

// Bất biến sau mọi PUT lỗi: response dạng { error: { code, message } }, DB không đổi
const expectFailure = (
  res: { status: number; body: { error?: { code: string; message: string } } },
  status: number,
  code: string,
) => {
  expect(res.status).toBe(status);
  expect(res.body.error?.code).toBe(code);
  expect(typeof res.body.error?.message).toBe("string");
  expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules/);
};

const fieldMessages = (res: {
  body: { error: { details?: { field: string; message: string }[] } };
}) => (res.body.error.details ?? []).map((d) => `${d.field}:${d.message}`);

describe("PUT /api/admin/seasonal-themes/:themeId – thành công", () => {
  it("TC-307: tạo lần đầu (version 0) → 200, version 1, updatedBy là Quản lý, có dòng trong DB", async () => {
    const res = await putTheme(admin, "noel", noelBody());
    expect(res.status).toBe(200);
    expect(res.body.data.theme).toEqual({
      id: "noel",
      name: "Noel",
      mode: "AUTO",
      scope: "SITE",
      start: md(12, 1),
      end: md(1, 10),
      priority: 1,
      defaults: { start: md(12, 1), end: md(1, 6), mode: "AUTO", scope: "TOGGLE" },
      version: 1,
      updatedAt: expect.any(String),
      updatedBy: { id: adminUser.id, name: adminUser.name },
    });
    const rows = await themeRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ themeId: "noel", scope: "SITE", endDay: 10, version: 1 });
  });

  it("TC-308: sửa lần hai với version 1 → version 2, updatedAt mới hơn, updatedBy đổi theo người sửa", async () => {
    const first = await putTheme(admin, "noel", noelBody());
    await new Promise((r) => setTimeout(r, 15));
    const res = await putTheme(admin2, "noel", noelBody({ version: 1, mode: "ON" }));
    expect(res.status).toBe(200);
    expect(res.body.data.theme.version).toBe(2);
    expect(res.body.data.theme.mode).toBe("ON");
    expect(res.body.data.theme.updatedBy.id).not.toBe(adminUser.id);
    expect(Date.parse(res.body.data.theme.updatedAt)).toBeGreaterThan(
      Date.parse(first.body.data.theme.updatedAt),
    );
  });

  it("TC-309: lưu lần lượt TOGGLE, SITE, SITE_FX và đọc lại đúng", async () => {
    let version = 0;
    for (const scope of ["TOGGLE", "SITE", "SITE_FX"]) {
      const res = await putTheme(admin, "noel", noelBody({ scope, version }));
      expect(res.status).toBe(200);
      version = res.body.data.theme.version;
      const list = await getAdmin(admin);
      expect(themeById(list, "noel").scope).toBe(scope);
    }
    expect(themeById(await getPublic(), "noel").scope).toBe("SITE_FX");
  });

  it("TC-315: lưu OFF kèm khoảng ngày, rồi AUTO không mất khoảng ngày", async () => {
    const off = await putTheme(
      admin,
      "noel",
      noelBody({ mode: "OFF", start: md(3, 1), end: md(3, 10) }),
    );
    expect(off.status).toBe(200);
    expect(off.body.data.theme).toMatchObject({ mode: "OFF", start: md(3, 1), end: md(3, 10) });
    const auto = await putTheme(
      admin,
      "noel",
      noelBody({ mode: "AUTO", start: md(3, 1), end: md(3, 10), version: 1 }),
    );
    expect(auto.status).toBe(200);
    expect(auto.body.data.theme).toMatchObject({ mode: "AUTO", start: md(3, 1), end: md(3, 10) });
  });
});

describe("PUT /api/admin/seasonal-themes/:themeId – dữ liệu sai (400)", () => {
  it("TC-310: scope sai → 400 'Mức độ không hợp lệ', DB không đổi", async () => {
    for (const scope of ["site_fx", "FX", "", null, 2, "OFF"]) {
      const res = await putTheme(admin, "noel", noelBody({ scope }));
      expectFailure(res, 400, "BAD_REQUEST");
      expect(fieldMessages(res)).toEqual(["scope:Mức độ không hợp lệ"]);
    }
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-311: mode sai → 400 'Chế độ không hợp lệ'", async () => {
    for (const mode of ["auto", "OFF ", "", null, "DISABLED"]) {
      const res = await putTheme(admin, "noel", noelBody({ mode }));
      expectFailure(res, 400, "BAD_REQUEST");
      expect(fieldMessages(res)).toEqual(["mode:Chế độ không hợp lệ"]);
    }
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-312: ngày không có thật → 400 'Ngày không hợp lệ' gắn đúng trường start / end", async () => {
    for (const [m, d] of [
      [2, 31],
      [2, 29],
      [12, 0],
      [13, 1],
      [4, 31],
    ] as const) {
      for (const field of ["start", "end"] as const) {
        const res = await putTheme(admin, "noel", noelBody({ [field]: md(m, d) }));
        expectFailure(res, 400, "BAD_REQUEST");
        const messages = fieldMessages(res);
        expect(messages.length).toBeGreaterThan(0);
        for (const msg of messages) {
          expect(msg.startsWith(`${field}`)).toBe(true);
          expect(msg.endsWith("Ngày không hợp lệ")).toBe(true);
        }
      }
    }
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-313: biên độ dài khoảng 62 / 23 / 1 ngày → 200; 63 và 365 ngày → 400 ở end", async () => {
    let version = 0;
    const ok = async (start: object, end: object) => {
      const res = await putTheme(admin, "noel", noelBody({ start, end, version }));
      expect(res.status).toBe(200);
      version = res.body.data.theme.version;
    };
    await ok(md(12, 1), md(1, 31));
    await ok(md(12, 15), md(1, 6));
    await ok(md(3, 1), md(3, 1));
    for (const end of [md(2, 1), md(11, 30)]) {
      const res = await putTheme(admin, "noel", noelBody({ start: md(12, 1), end, version }));
      expectFailure(res, 400, "BAD_REQUEST");
      expect(fieldMessages(res)).toEqual(["end:Khoảng hiện chủ đề tối đa 62 ngày"]);
    }
    expect((await themeRows())[0]?.version).toBe(version);
  });

  it("TC-314: khoảng ngày kiểm cả khi mode ON / OFF", async () => {
    for (const mode of ["OFF", "ON"]) {
      expectFailure(
        await putTheme(admin, "noel", noelBody({ mode, start: md(12, 1), end: md(2, 1) })),
        400,
        "BAD_REQUEST",
      );
      expectFailure(
        await putTheme(admin, "noel", noelBody({ mode, end: md(2, 31) })),
        400,
        "BAD_REQUEST",
      );
    }
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-316: thiếu / sai version, ngày sai kiểu, trường lạ → 400, không ghi", async () => {
    const { version: _omit, ...noVersion } = noelBody();
    const bodies: unknown[] = [noVersion];
    for (const version of [-1, 1.5, "1", null, 2_147_483_648, 1e12])
      bodies.push(noelBody({ version }));
    bodies.push(
      noelBody({ start: { month: "1", day: 1 } }),
      noelBody({ start: { month: 1.5, day: 1 } }),
    );
    for (const extra of [{ updatedById: 1 }, { themeId: "x" }, { priority: 9 }]) {
      bodies.push(noelBody(extra));
    }
    for (const body of bodies)
      expectFailure(await putTheme(admin, "noel", body), 400, "BAD_REQUEST");
    expect(await themeRows()).toHaveLength(0);
  });
});

describe("PUT /api/admin/seasonal-themes/:themeId – mã chủ đề, quyền, xung đột", () => {
  it("TC-318: chủ đề ngoài danh mục → 404; mã sai dạng → 400; không có dòng mới", async () => {
    expectFailure(await putTheme(admin, "xmas", noelBody()), 404, "SEASONAL_THEME_NOT_FOUND");
    expectFailure(await putTheme(admin, "Noel", noelBody()), 400, "BAD_REQUEST");
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-319: chưa đăng nhập 401; khách và nhân viên 403 FORBIDDEN; DB không đổi", async () => {
    expectFailure(await putTheme(null, "noel", noelBody()), 401, "UNAUTHORIZED");
    expectFailure(await putTheme(customer, "noel", noelBody()), 403, "FORBIDDEN");
    expectFailure(await putTheme(staff, "noel", noelBody()), 403, "FORBIDDEN");
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-320: Quản lý demo → 403 DEMO_ACCOUNT_READONLY, cấu hình không đổi", async () => {
    const res = await putTheme(demo, "noel", noelBody());
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: {
        code: "DEMO_ACCOUNT_READONLY",
        message: "Tài khoản demo không được thực hiện thao tác này",
      },
    });
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-321: body sai vẫn 403 với demo và khách (quyền kiểm trước validate)", async () => {
    expectFailure(
      await putTheme(demo, "noel", noelBody({ scope: "x" })),
      403,
      "DEMO_ACCOUNT_READONLY",
    );
    expectFailure(await putTheme(customer, "noel", noelBody({ scope: "x" })), 403, "FORBIDDEN");
  });

  it("TC-322: hai Quản lý cùng đọc version 1 → người sau nhận 409 SEASONAL_THEME_CHANGED", async () => {
    await putTheme(admin, "noel", noelBody());
    const first = await putTheme(admin, "noel", noelBody({ version: 1, scope: "SITE_FX" }));
    expect(first.status).toBe(200);
    const second = await putTheme(admin2, "noel", noelBody({ version: 1, scope: "TOGGLE" }));
    expect(second.status).toBe(409);
    expect(second.body).toEqual({
      error: {
        code: "SEASONAL_THEME_CHANGED",
        message: "Cấu hình vừa được người khác thay đổi, vui lòng tải lại",
      },
    });
    const rows = await themeRows();
    expect(rows[0]).toMatchObject({ scope: "SITE_FX", version: 2 });
  });

  it("TC-323: đã có dòng mà PUT version 0 hoặc version lớn hơn thực tế → 409, DB không đổi", async () => {
    await putTheme(admin, "noel", noelBody());
    const before = await themeRows();
    expectFailure(
      await putTheme(admin, "noel", noelBody({ version: 0, scope: "SITE_FX" })),
      409,
      "SEASONAL_THEME_CHANGED",
    );
    expectFailure(
      await putTheme(admin, "noel", noelBody({ version: 9, scope: "SITE_FX" })),
      409,
      "SEASONAL_THEME_CHANGED",
    );
    expect(await themeRows()).toEqual(before);
  });

  it("TC-323: version > 0 khi chưa có dòng → 409, không tạo dòng", async () => {
    expectFailure(
      await putTheme(admin, "noel", noelBody({ version: 1 })),
      409,
      "SEASONAL_THEME_CHANGED",
    );
    expect(await themeRows()).toHaveLength(0);
  });
});

describe("PUT /api/admin/seasonal-themes/:themeId – log", () => {
  it("TC-326: không log body, token hay cookie", async () => {
    const capture = captureLogs();
    try {
      const res = await putTheme(admin, "noel", noelBody({ scope: "SITE_FX" }));
      expect(res.status).toBe(200);
      const token = admin.replace("access_token=", "");
      const logged = capture.lines.join("\n");
      expect(logged).not.toContain(token);
      expect(logged).not.toContain("SITE_FX");
    } finally {
      capture.stop();
    }
  });
});

const LUNAR_MESSAGE = "Chủ đề Tết tính ngày theo âm lịch, không chỉnh được ngày";

describe("PUT /api/admin/seasonal-themes/tet (chủ đề âm lịch)", () => {
  it("TC-1507: body hợp lệ → 200, version 1, updatedBy, 4 cột ngày NULL", async () => {
    const res = await putTheme(admin, "tet", tetBody({ scope: "SITE_FX" }));
    expect(res.status).toBe(200);
    const theme = res.body.data.theme;
    expect(theme).toMatchObject({
      id: "tet",
      scope: "SITE_FX",
      calendar: "LUNAR",
      version: 1,
      updatedBy: { id: adminUser.id, name: adminUser.name },
    });
    expect(theme).not.toHaveProperty("start");
    expect(theme).not.toHaveProperty("end");
    expect(await themeRows()).toMatchObject([
      { themeId: "tet", startMonth: null, startDay: null, endMonth: null, endDay: null },
    ]);
  });

  it("TC-1508: PUT tiếp với version 1 → 200, version 2", async () => {
    await putTheme(admin, "tet", tetBody());
    const res = await putTheme(admin, "tet", tetBody({ version: 1, mode: "ON", scope: "SITE" }));
    expect(res.status).toBe(200);
    expect(res.body.data.theme).toMatchObject({ version: 2, mode: "ON", scope: "SITE" });
    expectFailure(
      await putTheme(admin, "tet", tetBody({ version: 1 })),
      409,
      "SEASONAL_THEME_CHANGED",
    );
  });

  it("TC-1509: có start → 400, details field start đúng thông báo, DB không đổi", async () => {
    const res = await putTheme(admin, "tet", tetBody({ start: md(12, 1) }));
    expectFailure(res, 400, "BAD_REQUEST");
    expect(res.body.error.details).toEqual([{ field: "start", message: LUNAR_MESSAGE }]);
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-1515: Quản lý demo → 403 DEMO_ACCOUNT_READONLY, DB không đổi", async () => {
    expectFailure(await putTheme(demo, "tet", tetBody()), 403, "DEMO_ACCOUNT_READONLY");
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-1516/1517: khách và nhân viên 403 FORBIDDEN; chưa đăng nhập 401", async () => {
    expectFailure(await putTheme(customer, "tet", tetBody()), 403, "FORBIDDEN");
    expectFailure(await putTheme(staff, "tet", tetBody()), 403, "FORBIDDEN");
    expectFailure(await putTheme(null, "tet", tetBody()), 401, "UNAUTHORIZED");
    for (const cookie of [customer, staff]) {
      expect((await getAdmin(cookie)).status).toBe(403);
    }
    expect((await getAdmin(null)).status).toBe(401);
    expect(await themeRows()).toHaveLength(0);
  });

  it("TC-1519: mã lạ với body Tết hoặc Noel → 404 SEASONAL_THEME_NOT_FOUND", async () => {
    expectFailure(await putTheme(admin, "xmas", noelBody()), 404, "SEASONAL_THEME_NOT_FOUND");
    expectFailure(
      await putTheme(admin, "xmas", { ...noelBody(), start: undefined, end: undefined }),
      400,
      "BAD_REQUEST",
    );
  });

  it("TC-1520: Noel không đổi: 200 không có calendar; ngày sai, > 62 ngày, thiếu start → 400", async () => {
    const ok = await putTheme(admin, "noel", noelBody({ end: md(1, 6) }));
    expect(ok.status).toBe(200);
    expect(ok.body.data.theme).not.toHaveProperty("calendar");
    expect(ok.body.data.theme).toMatchObject({ start: md(12, 1), end: md(1, 6) });
    expectFailure(
      await putTheme(admin, "noel", noelBody({ version: 1, start: md(2, 31) })),
      400,
      "BAD_REQUEST",
    );
    expectFailure(
      await putTheme(admin, "noel", noelBody({ version: 1, end: md(2, 15) })),
      400,
      "BAD_REQUEST",
    );
    expectFailure(
      await putTheme(admin, "noel", { mode: "AUTO", scope: "SITE", end: md(1, 6), version: 1 }),
      400,
      "BAD_REQUEST",
    );
  });
});

import request from "supertest";
import { app } from "../../app";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  NOW_EXPORT,
  D31,
  exportWorld,
  getExport,
  insertBookings,
  spreadBookings,
} from "../../../test/exportFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";
import { hasZipEnd, loadWorkbook, unzipParts } from "../../../test/xlsx";
import { exportLock } from "./exports.lock";

// excel-export TC-E01..E12, TC-J06 (Int): quyền, header, chỉ đọc. "Bây giờ" = 05/12/2026 10:00 VN.

let w: ExportWorld;
const RANGE = { from: D1, to: D31 };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  await insertBookings(spreadBookings(w.KA.user.id, [w.A1.id, w.A2.id, w.B1.id], D1, 10, 3));
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_EXPORT);
});
afterEach(() => {
  vi.useRealTimers();
  exportLock.reset();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const isJson = (res: { headers: Record<string, unknown> }) =>
  String(res.headers["content-type"]).includes("application/json");

describe("excel-export TC-E01..E04: 401 / 403 là JSON, không byte của file, vai trò trước validate", () => {
  it("không đăng nhập / cookie hỏng → 401", async () => {
    for (const cookie of [undefined, "access_token=khong-phai-token"]) {
      const res = await getExport(cookie, RANGE);
      expect(res.status).toBe(401);
      expect(isJson(res)).toBe(true);
      expect(res.body.error.code).toMatch(/UNAUTHORIZED|SESSION_EXPIRED/);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  });

  it("token bị tăng tokenVersion → 401", async () => {
    const stale = await cookieFor({ id: w.QL.user.id, role: Role.ADMIN, tokenVersion: 99 });
    expect((await getExport(stale, RANGE)).status).toBe(401);
  });

  it("khách hàng và nhân viên → 403 FORBIDDEN, kể cả khi tham số sai (TC-E04)", async () => {
    for (const who of [w.KA, w.NV]) {
      for (const query of [
        RANGE,
        {},
        { ...RANGE, id: 1 },
        { ...RANGE, foo: "bar" },
        { venueId: 999 },
      ]) {
        const res = await getExport(who.cookie, query);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
        expect(isJson(res)).toBe(true);
        expect(Buffer.isBuffer(res.body)).toBe(false); // không có byte nào của file (PK…)
        expect(res.headers["content-disposition"]).toBeUndefined();
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    }
  });

  it("TC-E05: 403 không tốn lượt của ai", async () => {
    for (let k = 0; k < 30; k++) expect((await getExport(w.KA.cookie, RANGE)).status).toBe(403);
    for (let k = 0; k < 5; k++) expect((await getExport(w.QL.cookie, RANGE)).status).toBe(200);
  });
});

describe("excel-export TC-E07: vai trò đọc từ DB", () => {
  it("Quản lý bị đổi vai trò sau khi đăng nhập → không xuất được bằng cookie cũ", async () => {
    const admin = await prisma.user.create({
      data: {
        email: `test-e07-${Date.now()}@test.local`,
        name: "Tạm",
        passwordHash: "x",
        role: Role.ADMIN,
      },
    });
    const cookie = await cookieFor(admin);
    expect((await getExport(cookie, RANGE)).status).toBe(200);
    await prisma.user.update({ where: { id: admin.id }, data: { role: Role.CUSTOMER } });
    expect([401, 403]).toContain((await getExport(cookie, RANGE)).status);
    await prisma.user.delete({ where: { id: admin.id } });
  });
});

describe("excel-export TC-E08: header của file", () => {
  it("200: Content-Type xlsx, attachment, tên BR-11, no-store + no-transform, chunked", async () => {
    const res = await getExport(w.QL.cookie, { ...RANGE, venueId: w.A.id });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const name = `bao-cao-dat-san_${w.A.slug}_${D1}_${D31}.xlsx`;
    expect(res.headers["content-disposition"]).toBe(
      `attachment; filename="${name}"; filename*=UTF-8''${name}`,
    );
    expect(res.headers["cache-control"]).toBe("no-store, no-transform");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-length"]).toBeUndefined();
    expect(res.headers["transfer-encoding"]).toBe("chunked");
    expect(hasZipEnd(res.body)).toBe(true);
    const wb = await loadWorkbook(res.body);
    expect(wb.worksheets).toHaveLength(6);
  });

  it("không có venueId → tên file không có phần slug", async () => {
    const res = await getExport(w.QL.cookie, RANGE);
    expect(res.headers["content-disposition"]).toContain(
      `filename="bao-cao-dat-san_${D1}_${D31}.xlsx"`,
    );
  });
});

describe("excel-export TC-E09: mọi phản hồi lỗi no-store", () => {
  it("400, 404", async () => {
    for (const query of [{}, { ...RANGE, venueId: 2_000_000_000 }]) {
      const res = await getExport(w.QL.cookie, query);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  });
});

describe("excel-export TC-E11/E12: không có route ghi; CORS", () => {
  it("POST / PUT / DELETE / PATCH → 404 (không có route)", async () => {
    for (const method of ["post", "put", "delete", "patch"] as const) {
      const res = await request(app)
        [method]("/api/admin/exports/bookings")
        .set("Cookie", w.QL.cookie)
        .send({});
      expect(res.status).toBe(404);
    }
  });

  it("Origin lạ không được Access-Control-Allow-Origin", async () => {
    const res = await getExport(w.QL.cookie, RANGE).set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("excel-export TC-J06: thuộc tính file không có tên / email người xuất", () => {
  it("creator và lastModifiedBy cố định", async () => {
    const res = await getExport(w.QL.cookie, RANGE);
    const parts = await unzipParts(res.body);
    const core = parts["docProps/core.xml"] ?? "";
    expect(core).toContain("<dc:creator>Sports Facility Management</dc:creator>");
    expect(core).toContain("<cp:lastModifiedBy>Sports Facility Management</cp:lastModifiedBy>");
    expect(core).not.toContain("@");
    expect(core).not.toContain("Nguyễn Văn Quản");
    expect(`${parts["docProps/app.xml"]}`).not.toContain("@");
  });
});

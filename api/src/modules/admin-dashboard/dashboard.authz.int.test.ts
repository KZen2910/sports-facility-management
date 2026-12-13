import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type DashboardPath,
  type DashboardWorld,
  MAX_INT,
  N0,
  dashboardWorld,
  getDash,
  mkB,
  vn,
} from "../../../test/dashboardFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-065..TC-070 (tham số, 404, route), TC-075..TC-080 (quyền, no-store, demo, rate
// limit) – design 2.1, 2.7.

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

const SECRET = process.env["JWT_SECRET"] ?? "";
const ALL: DashboardPath[] = ["revenue", "today", "occupancy", "overdue-tasks"];
const WITH_VENUE: DashboardPath[] = ["revenue", "today", "occupancy"];

let w: DashboardWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
  // Một đơn hôm nay để "Sắp diễn ra" có họ tên khách
  await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn("2026-11-26", "18:00") });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ql = () => cookieFor(w.QL.user);
type Detail = { field: string; message: string };

describe("admin-dashboard TC-065: 400 venueId", () => {
  const bad = [
    "venueId=abc",
    "venueId=0",
    "venueId=-1",
    "venueId=1.5",
    "venueId=1e1",
    "venueId=%202",
    "venueId=0x10",
    "venueId=",
    "venueId=2147483648",
    "venueId=1&venueId=2",
  ];
  it.each(WITH_VENUE.flatMap((p) => bad.map((q) => [p, q] as const)))("%s ?%s", async (p, q) => {
    const res = await getDash(p, await ql(), q);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect((res.body.error.details as Detail[])[0]).toEqual({
      field: "venueId",
      message: "Mã không hợp lệ",
    });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data).toBeUndefined();
  });
});

describe("admin-dashboard TC-066: 400 range", () => {
  it.each([
    "range=15",
    "range=07",
    "range=7.0",
    "range=",
    "range=abc",
    "range=-7",
    "range=7&range=30",
    "range=30&range=30",
  ])("occupancy ?%s", async (q) => {
    const res = await getDash("occupancy", await ql(), q);
    expect(res.status).toBe(400);
    expect((res.body.error.details as Detail[])[0]).toEqual({
      field: "range",
      message: "Khoảng thời gian không hợp lệ",
    });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("vắng range → 200 range 7; range=30 → 30", async () => {
    expect((await getDash("occupancy", await ql())).body.data.range).toBe(7);
    expect((await getDash("occupancy", await ql(), "range=30")).body.data.range).toBe(30);
  });
});

describe("admin-dashboard TC-067: 404 VENUE_NOT_FOUND", () => {
  it.each(WITH_VENUE)("%s ?venueId=2147483647", async (p) => {
    const res = await getDash(p, await ql(), { venueId: MAX_INT });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" },
    });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("validate trước tra cụm: occupancy ?venueId=2147483647&range=15 → 400", async () => {
    const res = await getDash("occupancy", await ql(), `venueId=${MAX_INT}&range=15`);
    expect(res.status).toBe(400);
  });
});

describe("admin-dashboard TC-068: tham số lạ bị bỏ", () => {
  it("RV ?range=30&foo=1, TD ?range=abc, OC ?venueId=A&foo[]=1 → 200 như không có", async () => {
    const rv = await getDash("revenue", await ql(), "range=30&foo=1");
    expect(rv.status).toBe(200);
    expect(rv.body).toEqual((await getDash("revenue", await ql())).body);
    const td = await getDash("today", await ql(), "range=abc");
    expect(td.status).toBe(200);
    expect(td.body).toEqual((await getDash("today", await ql())).body);
    const oc = await getDash("occupancy", await ql(), `venueId=${w.A.id}&foo[]=1`);
    expect(oc.status).toBe(200);
    expect(oc.body).toEqual((await getDash("occupancy", await ql(), { venueId: w.A.id })).body);
  });
});

describe("admin-dashboard TC-069: cụm ngừng vẫn xem được", () => {
  it("RV, TD ?venueId=X → 200 số liệu X1; OC → hasActiveCourts false", async () => {
    await mkB({
      userId: w.KA.user.id,
      courtId: w.X1.id,
      startAt: vn("2026-11-26", "19:00"),
      price: 222_000,
    });
    const rv = await getDash("revenue", await ql(), { venueId: w.X.id });
    expect(rv.status).toBe(200);
    expect(rv.body.data.periods[0]).toMatchObject({ amount: "222000", count: 1 });
    const td = await getDash("today", await ql(), { venueId: w.X.id });
    expect(td.body.data.counts.playing).toBe(1);
    const oc = await getDash("occupancy", await ql(), { venueId: w.X.id });
    expect(oc.body.data).toMatchObject({ hasActiveCourts: false, hours: [] });
  });
});

describe("admin-dashboard TC-070: route không khớp, không có route ghi", () => {
  const calls = [
    (c?: string) =>
      request(app)
        .post("/api/admin/dashboard/revenue")
        .set("Cookie", c ?? ""),
    (c?: string) =>
      request(app)
        .put("/api/admin/dashboard/revenue")
        .set("Cookie", c ?? ""),
    (c?: string) =>
      request(app)
        .delete("/api/admin/dashboard/revenue")
        .set("Cookie", c ?? ""),
    (c?: string) =>
      request(app)
        .get("/api/admin/dashboard")
        .set("Cookie", c ?? ""),
    (c?: string) =>
      request(app)
        .get("/api/admin/dashboard/khong-co")
        .set("Cookie", c ?? ""),
  ];
  it("QL → 404 NOT_FOUND no-store; chưa đăng nhập → 401", async () => {
    const bookingsBefore = await prisma.booking.count();
    for (const call of calls) {
      const res = await call(await ql());
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
      expect(res.body.error.message).toMatch(/^Không có route /);
      expect(res.headers["cache-control"]).toBe("no-store");
      const anon = await call();
      expect(anon.status).toBe(401);
    }
    expect(await prisma.booking.count()).toBe(bookingsBefore);
  });
});

describe("admin-dashboard TC-075: 401", () => {
  it("không cookie, ký sai, hết hạn, token_version tăng, tài khoản ngừng – kể cả venueId=abc", async () => {
    const t = Math.floor(N0.getTime() / 1000);
    const expired = jwt.sign(
      { sub: String(w.QL.user.id), role: "ADMIN", tv: 0, iat: t - 100, exp: t - 1 },
      SECRET,
      { algorithm: "HS256" },
    );
    const forged = jwt.sign({ sub: String(w.QL.user.id), role: "ADMIN", tv: 0 }, "khoa-sai-0123", {
      algorithm: "HS256",
    });
    const bumped = (await createCustomer({ role: Role.ADMIN })).user;
    const bumpedCookie = await cookieFor(bumped);
    await prisma.user.update({ where: { id: bumped.id }, data: { tokenVersion: 1 } });
    const inactive = (await createCustomer({ role: Role.ADMIN })).user;
    const inactiveCookie = await cookieFor(inactive);
    await prisma.user.update({ where: { id: inactive.id }, data: { isActive: false } });

    for (const p of ALL) {
      for (const cookie of [
        undefined,
        `access_token=${forged}`,
        `access_token=${expired}`,
        bumpedCookie,
        inactiveCookie,
      ]) {
        for (const q of ["", "venueId=abc"]) {
          const res = await getDash(p, cookie, q);
          expect(res.status, `${p} ${q} ${cookie?.slice(0, 24)}`).toBe(401);
          expect(["UNAUTHORIZED", "SESSION_EXPIRED"]).toContain(res.body.error.code);
          expect(res.headers["cache-control"]).toBe("no-store");
          expect(res.body.data).toBeUndefined();
        }
      }
    }
  });
});

describe("admin-dashboard TC-076: 403 trước validate", () => {
  it("STAFF, CUSTOMER × 4 API × tham số sai / cụm không tồn tại → 403", async () => {
    for (const p of ALL) {
      for (const who of [w.NV.user, w.KA.user]) {
        for (const q of ["", "venueId=abc", `venueId=${MAX_INT}`, "range=15"]) {
          const res = await getDash(p, await cookieFor(who), q);
          expect(res.status, `${p} ${who.role} ${q}`).toBe(403);
          expect(res.body).toEqual({
            error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
          });
          expect(res.headers["cache-control"]).toBe("no-store");
        }
      }
    }
  });
});

describe("admin-dashboard TC-077: vai trò đọc lại mỗi request", () => {
  it("200 → đổi thành STAFF → 403 → đổi lại ADMIN → 200", async () => {
    expect((await getDash("revenue", await ql())).status).toBe(200);
    await prisma.user.update({ where: { id: w.QL.user.id }, data: { role: Role.STAFF } });
    try {
      expect((await getDash("revenue", await ql())).status).toBe(403);
    } finally {
      await prisma.user.update({ where: { id: w.QL.user.id }, data: { role: Role.ADMIN } });
    }
    expect((await getDash("revenue", await ql())).status).toBe(200);
  });
});

describe("admin-dashboard TC-078: no-store ở mọi response", () => {
  it("200, 400, 401, 403, 404 × 4 API", async () => {
    for (const p of ALL) {
      const cases: Array<[number, request.Test]> = [
        [200, getDash(p, await ql())],
        [401, getDash(p, undefined)],
        [403, getDash(p, await cookieFor(w.NV.user))],
      ];
      if (p !== "overdue-tasks") {
        cases.push([400, getDash(p, await ql(), "venueId=abc")]);
        cases.push([404, getDash(p, await ql(), { venueId: MAX_INT })]);
      }
      for (const [status, call] of cases) {
        const res = await call;
        expect(res.status, `${p} ${status}`).toBe(status);
        expect(res.headers["cache-control"], `${p} ${status}`).toBe("no-store");
      }
    }
  });
});

describe("admin-dashboard TC-079: Quản lý demo xem như Quản lý thường", () => {
  it("4 API: số liệu giống hệt QL; customerName họ tên thật; không email / SĐT", async () => {
    const demo = await cookieFor(w.QLD.user);
    for (const p of ALL) {
      for (const q of p === "overdue-tasks" ? [""] : ["", `venueId=${w.A.id}`]) {
        const a = await getDash(p, await ql(), q);
        const d = await getDash(p, demo, q);
        expect(d.status).toBe(200);
        expect(d.body).toEqual(a.body);
      }
    }
    const td = await getDash("today", demo, { venueId: w.A.id });
    expect(td.body.data.upcoming[0].customerName).toBe("Nguyễn Văn An");
    const json = JSON.stringify(td.body);
    expect(json).not.toContain(w.KA.user.email);
    expect(json).not.toContain("0912345678");
  });
});

describe("admin-dashboard TC-080: rate limit chung (không limiter riêng)", () => {
  it("header RateLimit-Policy giống route quản trị khác", async () => {
    const other = await request(app)
      .get("/api/admin/venues")
      .set("Cookie", await ql());
    const policy = other.headers["ratelimit-policy"];
    expect(policy).toBeDefined();
    for (const p of ALL) {
      const res = await getDash(p, await ql());
      expect(res.headers["ratelimit-policy"]).toBe(policy);
    }
  });
});

// Trạng thái đơn không đổi sau các request đọc (chỉ đọc – BR-01)
describe("admin-dashboard: chỉ đọc", () => {
  it("gọi 4 API không đổi trạng thái đơn nào", async () => {
    const snapshot = () =>
      prisma.booking.groupBy({ by: ["status"], _count: true, orderBy: { status: "asc" } });
    const before = await snapshot();
    for (const p of ALL) await getDash(p, await ql(), {});
    expect(await snapshot()).toEqual(before);
    expect(Object.values(BookingStatus)).toContain("CONFIRMED");
  });
});

import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { clearsCookie } from "../../../test/meFixtures";
import {
  CD,
  CL,
  CS,
  ME,
  N0,
  type PeopleWorld,
  SC,
  SL,
  SP,
  SS,
  SV,
  accountOf,
  deactivateBody,
  loginAs,
  peopleWorld,
  person,
  testEmail,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// people quyền (test-cases mục 11, 13, một phần mục 10): TC-073, TC-077, TC-080..TC-082, TC-093.

let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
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

// 8 route; body hợp lệ cho route ghi
const routes = (): Array<[string, (cookie: string | undefined) => request.Test]> => [
  ["SL", (c) => SL(c)],
  ["SC", (c) => SC(c, { name: "Trần Bình", email: testEmail("authz") })],
  ["SV", (c) => SV(c, w.NV1.user.id, { venueIds: [w.A.id] })],
  ["SP", (c) => SP(c, w.NV1.user.id)],
  ["SS", (c) => SS(c, w.NV1.user.id, { isActive: false })],
  ["CL", (c) => CL(c)],
  ["CD", (c) => CD(c, w.KA.user.id)],
  ["CS", (c) => CS(c, w.KA.user.id, { isActive: false })],
];

describe("people TC-080: 401 cả 8 route", () => {
  it("không cookie, ký sai, hết hạn, user đã xoá, tv cũ, Quản lý bị ngừng → 401, no-store, không đổi gì", async () => {
    const gone = await person(Role.ADMIN, "QL đã xoá");
    await prisma.user.delete({ where: { id: gone.user.id } });
    const oldTv = await person(Role.ADMIN, "QL tv cũ");
    await prisma.user.update({
      where: { id: oldTv.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const off = await person(Role.ADMIN, "QL ngừng");
    await prisma.user.update({ where: { id: off.user.id }, data: { isActive: false } });
    const sign = (secret: string, exp: number) =>
      `access_token=${jwt.sign({ sub: String(w.QL.user.id), tv: 0 }, secret, { algorithm: "HS256", expiresIn: exp })}`;
    const cookies = [
      undefined,
      sign("khac-hoan-toan-secret-0123456789abcdef", 3600),
      sign(env.JWT_SECRET, -60),
      gone.cookie,
      oldTv.cookie,
      off.cookie,
    ];
    const nv1 = await accountOf(w.NV1.user.id);
    const ka = await accountOf(w.KA.user.id);
    const users = await prisma.user.count();
    for (const [name, send] of routes()) {
      for (const cookie of cookies) {
        const res = await send(cookie);
        expect(res.status, `${name}`).toBe(401);
        expect(["UNAUTHORIZED", "SESSION_EXPIRED"]).toContain(res.body.error.code);
        expect(res.get("Cache-Control")).toBe("no-store");
      }
    }
    expect(await accountOf(w.NV1.user.id)).toEqual(nv1);
    expect(await accountOf(w.KA.user.id)).toEqual(ka);
    expect(await prisma.user.count()).toBe(users);
  });
});

describe("people TC-081, TC-082: 403 với STAFF / CUSTOMER trước mọi thứ khác", () => {
  it("people TC-081: 8 route × NV1, KA (kể cả tham số sai / trường lạ / chính mình) → 403", async () => {
    const before = [await accountOf(w.NV1.user.id), await accountOf(w.KA.user.id)];
    for (const who of [w.NV1, w.KA]) {
      for (const [name, send] of routes()) {
        const res = await send(who.cookie);
        expect(res.status, name).toBe(403);
        expect(res.body).toEqual({
          error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
        });
        expect(res.get("Cache-Control")).toBe("no-store");
      }
      const bad = [
        SL(who.cookie, { status: "abc" }),
        SV(who.cookie, "abc", { venueIds: [] }),
        SC(who.cookie, { role: "ADMIN" }),
        SS(who.cookie, who.user.id, { isActive: false }),
        SP(who.cookie, who.user.id),
        CS(who.cookie, who.user.id, { isActive: true }),
      ];
      for (const r of await Promise.all(bad)) expect(r.status).toBe(403);
    }
    expect([await accountOf(w.NV1.user.id), await accountOf(w.KA.user.id)]).toEqual(before);
  });

  it("people TC-082: vai trò đọc lại mỗi request (ADMIN → STAFF → ADMIN)", async () => {
    const ql = await person(Role.ADMIN, "QL đổi vai trò");
    expect((await SL(ql.cookie)).status).toBe(200);
    await prisma.user.update({ where: { id: ql.user.id }, data: { role: Role.STAFF } });
    expect((await SL(ql.cookie)).status).toBe(403);
    expect((await SC(ql.cookie, { name: "Ab", email: testEmail("x") })).status).toBe(403);
    await prisma.user.update({ where: { id: ql.user.id }, data: { role: Role.ADMIN } });
    expect((await SL(ql.cookie)).status).toBe(200);
  });
});

describe("people TC-073, TC-077: requireAuth kiểm is_active", () => {
  it("people TC-073: is_active = false (tv giữ) → 401 ở ME, /api/me/bookings, PATCH /api/me; bật lại: agent giữ cookie cũ → 200", async () => {
    const ka = await person(Role.CUSTOMER, "KA73");
    const cookie = await loginAs(ka.user.email);
    await prisma.user.update({ where: { id: ka.user.id }, data: { isActive: false } });
    const calls = [
      ME(cookie),
      request(app).get("/api/me/bookings").set("Cookie", cookie),
      request(app).patch("/api/me").set("Cookie", cookie).send({ name: "Tên mới" }),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("SESSION_EXPIRED");
      expect(clearsCookie(res)).toBe(true);
    }
    await prisma.user.update({ where: { id: ka.user.id }, data: { isActive: true } });
    // Trình duyệt đã xoá cookie → 401 UNAUTHORIZED; client còn giữ cookie cũ (tv khớp) → 200
    expect((await ME(undefined)).body.error.code).toBe("UNAUTHORIZED");
    expect((await ME(cookie)).status).toBe(200);
  });

  // TC-077 ghi "quote cần đăng nhập → 401" nhưng GET /api/bookings/quote là route CÔNG KHAI (booking
  // TL-5, không requireAuth) → khách ngừng vẫn báo giá được như khách chưa đăng nhập (ghi ở design 10).
  it("people TC-077: route công khai (venues, quote) vẫn dùng được với cookie khách ngừng; ME 401", async () => {
    const kn = await person(Role.CUSTOMER, "KN77");
    const cookie = await cookieFor(kn.user);
    await prisma.user.update({ where: { id: kn.user.id }, data: { isActive: false } });
    expect((await request(app).get("/api/venues")).status).toBe(200);
    expect((await request(app).get("/api/venues").set("Cookie", cookie)).status).toBe(200);
    const quote = await request(app)
      .get("/api/bookings/quote")
      .query({
        courtId: w.A1.id,
        startAt: "2026-11-26T01:00:00.000Z",
        endAt: "2026-11-26T02:00:00.000Z",
      })
      .set("Cookie", cookie);
    expect(quote.status).toBe(200);
    expect((await ME(cookie)).status).toBe(401);
  });
});

describe("people TC-093: mọi body ghi đều strict", () => {
  it("5 route × trường lạ → 400 'Dữ liệu có trường không được phép', DB không đổi", async () => {
    const extras: Array<Record<string, unknown>> = [
      { role: "ADMIN" },
      { isAdmin: true },
      { tokenVersion: 9 },
      { passwordHash: "x" },
      { userId: 1 },
    ];
    const nv1 = await accountOf(w.NV1.user.id);
    const ka = await accountOf(w.KA.user.id);
    const users = await prisma.user.count();
    for (const extra of extras) {
      const sends = [
        SC(w.QL.cookie, { name: "Trần Bình", email: testEmail("strict"), ...extra }),
        SV(w.QL.cookie, w.NV1.user.id, { venueIds: [w.B.id], email: "x@y.z", ...extra }),
        SP(w.QL.cookie, w.NV1.user.id, extra),
        SS(w.QL.cookie, w.NV1.user.id, { isActive: false, email: "x@y.z", ...extra }),
        CS(w.QL.cookie, w.KA.user.id, { ...deactivateBody(), email: "x@y.z", ...extra }),
      ];
      for (const res of await Promise.all(sends)) {
        expect(res.status).toBe(400);
        expect(res.body.error.details).toContainEqual({
          field: "",
          message: "Dữ liệu có trường không được phép",
        });
      }
    }
    const raw = '{"__proto__":{"role":"ADMIN"},"isActive":false}';
    const proto = await SS(w.QL.cookie, w.NV1.user.id)
      .set("Content-Type", "application/json")
      .send(raw);
    expect(proto.status).toBe(400);
    expect(await accountOf(w.NV1.user.id)).toEqual(nv1);
    expect(await accountOf(w.KA.user.id)).toEqual(ka);
    expect(await prisma.user.count()).toBe(users);
  });
});

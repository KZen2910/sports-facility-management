import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import {
  MISSING_ID,
  N0,
  type PeopleWorld,
  peopleWorld,
  testEmail,
} from "../../../test/peopleFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createAdminBookingRouters } from "../admin-bookings/adminBookings.routes";
import { createAdminCancelLimiter } from "../admin-bookings/adminBookings.rateLimit";
import {
  PEOPLE_WRITE_USER_LIMIT,
  createPeopleWriteLimiter,
  peopleWriteLimitFor,
  peopleWriteRateKey,
} from "./people.rateLimit";
import { createPeopleRouters } from "./people.routes";

// people rate limit (test-cases mục 12): TC-090, TC-091.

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

const appWith = (limit: number) => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  const r = createPeopleRouters({
    writeLimiter: createPeopleWriteLimiter(limit),
    demoReadonlyEmails: [],
  });
  a.use("/api/admin/staff", r.staff);
  a.use("/api/admin/customers", r.customers);
  a.use(errorHandler);
  return a;
};

describe("people TC-090: một bộ đếm chung / tài khoản, đếm mọi kết quả", () => {
  it("5 lượt (201, 200, 200, 400, 404) rồi lượt 6 → 429; GET không đếm; QL2 riêng; khách luôn 403", async () => {
    const a = appWith(5);
    const as = (cookie: string) => ({
      sc: () =>
        request(a)
          .post("/api/admin/staff")
          .set("Cookie", cookie)
          .send({ name: "Ab", email: testEmail("rl") }),
    });
    const ql = w.QL.cookie;
    const codes = [
      (await as(ql).sc()).status,
      (
        await request(a)
          .put(`/api/admin/staff/${w.NV1.user.id}/venues`)
          .set("Cookie", ql)
          .send({ venueIds: [w.A.id] })
      ).status,
      (await request(a).post(`/api/admin/staff/${w.NV1.user.id}/reset-password`).set("Cookie", ql))
        .status,
      (
        await request(a)
          .patch(`/api/admin/staff/${w.NV1.user.id}/status`)
          .set("Cookie", ql)
          .send({ isActive: "x" })
      ).status,
      (
        await request(a)
          .patch(`/api/admin/customers/${MISSING_ID}/status`)
          .set("Cookie", ql)
          .send({ isActive: false })
      ).status,
    ];
    expect(codes).toEqual([201, 200, 200, 400, 404]);
    const users = await prisma.user.count();
    const sixth = await as(ql).sc();
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual({
      error: { code: "TOO_MANY_REQUESTS", message: "Bạn thao tác quá nhanh, vui lòng thử lại sau" },
    });
    expect(sixth.get("Cache-Control")).toBe("no-store");
    expect(await prisma.user.count()).toBe(users);
    for (let i = 0; i < 3; i++) {
      expect((await request(a).get("/api/admin/staff").set("Cookie", ql)).status).toBe(200);
      expect((await request(a).get("/api/admin/customers").set("Cookie", ql)).status).toBe(200);
      expect(
        (await request(a).get(`/api/admin/customers/${w.KA.user.id}`).set("Cookie", ql)).status,
      ).toBe(200);
    }
    expect((await as(w.QL2.cookie).sc()).status).toBe(201);
    for (let i = 0; i < 10; i++) expect((await as(w.KA.cookie).sc()).status).toBe(403);
  });
});

describe("people TC-091: giá trị thật cố định, khoá riêng với huỷ hộ", () => {
  it("production: 30 / 15 phút; không đọc biến môi trường; khoá admin-people:user:<id>", () => {
    process.env["PEOPLE_WRITE_LIMIT"] = "1000";
    try {
      expect(peopleWriteLimitFor("production")).toEqual({
        windowMs: 900_000,
        limit: 30,
        message: "Bạn thao tác quá nhanh, vui lòng thử lại sau",
      });
      expect(PEOPLE_WRITE_USER_LIMIT).toBe(30);
    } finally {
      delete process.env["PEOPLE_WRITE_LIMIT"];
    }
    const req = { user: { id: 42 } } as unknown as express.Request;
    expect(peopleWriteRateKey(req)).toBe("admin-people:user:42");
  });

  it("hết lượt huỷ hộ không ảnh hưởng bộ đếm people", async () => {
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    const ab = createAdminBookingRouters({ cancelLimiter: createAdminCancelLimiter(1) });
    a.use("/api/admin/bookings", ab.bookings);
    const p = createPeopleRouters({
      writeLimiter: createPeopleWriteLimiter(2),
      demoReadonlyEmails: [],
    });
    a.use("/api/admin/staff", p.staff);
    a.use(errorHandler);
    const ql = w.QL.cookie;
    await request(a)
      .post(`/api/admin/bookings/${MISSING_ID}/cancel`)
      .set("Cookie", ql)
      .send({ reason: "abcdef" });
    const blocked = await request(a)
      .post(`/api/admin/bookings/${MISSING_ID}/cancel`)
      .set("Cookie", ql)
      .send({ reason: "abcdef" });
    expect(blocked.status).toBe(429);
    const ss = await request(a)
      .patch(`/api/admin/staff/${w.NV1.user.id}/status`)
      .set("Cookie", ql)
      .send({ isActive: false });
    expect(ss.status).toBe(200);
  });
});

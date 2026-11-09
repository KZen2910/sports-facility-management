import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { base, insertRules, r, rulesOf } from "../../../test/pricingFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createUserWithCookie,
  createVenue,
} from "../../../test/venueFixtures";

// TC-001..TC-005: phân quyền 5 route bảng giá (AC-01.6, BR-01, design 2). Cần MySQL test.

let court1 = 0;
let court2 = 0;
let customer = "";
let staff = "";

type Call = {
  name: string;
  method: "get" | "post" | "put";
  path: () => string;
  body?: object;
};

const calls: Call[] = [
  { name: "P1", method: "get", path: () => base(court1) },
  {
    name: "P2",
    method: "put",
    path: () => `${base(court1)}/days/1`,
    body: { rules: [r("06:00", "23:00")] },
  },
  {
    name: "P3",
    method: "post",
    path: () => `${base(court1)}/copy-days`,
    body: { fromDay: 1, toDays: [2] },
  },
  { name: "P4", method: "get", path: () => `${base(court1)}/copy-targets` },
  {
    name: "P5",
    method: "post",
    path: () => `${base(court1)}/copy-courts`,
    body: { targetCourtIds: [court2] },
  },
];

const send = (call: Call, cookie?: string) => {
  let req = request(app)[call.method](call.path());
  if (cookie) req = req.set("Cookie", cookie);
  return call.body ? req.send(call.body) : req;
};

const FORBIDDEN = { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const sport = await createSport();
  const venue = await createVenue();
  court1 = (await createCourt(venue.id, sport.id, { name: "Sân 1", withPrices: false })).id;
  court2 = (await createCourt(venue.id, sport.id, { name: "Sân 2", withPrices: false })).id;
  await insertRules(court1, 1, [r("06:00", "17:00"), r("17:00", "23:00", 300_000)]);
  await insertRules(court2, 1, [r("06:00", "23:00", 150_000)]);
  customer = (await createUserWithCookie(Role.CUSTOMER)).cookie;
  const staffUser = await createUserWithCookie(Role.STAFF);
  staff = staffUser.cookie;
  // STAFF được gán vào cụm của sân vẫn không có quyền (TC-003)
  await prisma.staffVenue.create({ data: { userId: staffUser.user.id, venueId: venue.id } });
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("Phân quyền /api/admin/courts/:id/price-rules", () => {
  it.each(calls)("TC-001: $name không cookie → 401, dữ liệu không đổi", async (call) => {
    const before = await rulesOf([court1, court2]);
    const res = await send(call);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(await rulesOf([court1, court2])).toEqual(before);
  });

  it.each(calls)("TC-002: $name CUSTOMER → 403, không trả dữ liệu", async (call) => {
    const before = await rulesOf([court1, court2]);
    const res = await send(call, customer);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: FORBIDDEN });
    expect(await rulesOf([court1, court2])).toEqual(before);
  });

  it.each(calls)("TC-003: $name STAFF (đã gán cụm) → 403", async (call) => {
    const before = await rulesOf([court1, court2]);
    const res = await send(call, staff);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: FORBIDDEN });
    expect(await rulesOf([court1, court2])).toEqual(before);
  });

  it("TC-004: quyền được kiểm trước validate (không lộ details)", async () => {
    const results = await Promise.all([
      request(app)
        .put(`${base(court1)}/days/9`)
        .set("Cookie", staff)
        .send({}),
      request(app)
        .post(`${base(court1)}/copy-days`)
        .set("Cookie", staff)
        .send({}),
      request(app)
        .post(`${base(court1)}/copy-courts`)
        .set("Cookie", staff)
        .send({}),
    ]);
    for (const res of results) {
      expect(res.status).toBe(403);
      expect(res.body.error.details).toBeUndefined();
    }
    const anon = await request(app).get("/api/admin/courts/abc/price-rules");
    expect(anon.status).toBe(401);
    expect(anon.body.error.details).toBeUndefined();
  });

  it("TC-005: vai trò đọc từ DB – ADMIN bị hạ xuống STAFF thì cookie cũ bị 403", async () => {
    const { user, cookie } = await createUserWithCookie(Role.ADMIN);
    await prisma.user.update({ where: { id: user.id }, data: { role: Role.STAFF } });
    const before = await rulesOf([court1]);
    const res = await request(app)
      .put(`${base(court1)}/days/1`)
      .set("Cookie", cookie)
      .send({ rules: [r("06:00", "23:00")] });
    expect(res.status).toBe(403);
    expect(await rulesOf([court1])).toEqual(before);
  });
});

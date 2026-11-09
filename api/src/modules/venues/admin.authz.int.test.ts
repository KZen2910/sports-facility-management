import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createUserWithCookie,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// TC-001..TC-009: phân quyền mọi route /api/admin/* (AC-01.5, BR-01, BR-07). Cần MySQL test.

let venueId = 0;
let courtId = 0;
let sportId = 0;
let admin = "";
let customer = "";
let staff = "";

type Call = {
  name: string;
  method: "get" | "post" | "put" | "patch";
  path: () => string;
  body?: object;
};

const venueBody = () => ({
  name: "QA Cụm quyền",
  slug: `qa-authz-${uid()}`,
  address: "Số 1 Đường Test",
  openTime: "06:00",
  closeTime: "23:00",
});

const calls: Call[] = [
  { name: "E1", method: "get", path: () => "/api/admin/venues" },
  { name: "E2", method: "post", path: () => "/api/admin/venues", body: venueBody() },
  { name: "E3", method: "get", path: () => `/api/admin/venues/${venueId}` },
  { name: "E4", method: "put", path: () => `/api/admin/venues/${venueId}`, body: venueBody() },
  {
    name: "E5",
    method: "patch",
    path: () => `/api/admin/venues/${venueId}/status`,
    body: { isActive: false },
  },
  {
    name: "E6",
    method: "post",
    path: () => `/api/admin/venues/${venueId}/courts`,
    body: { name: "Sân mới", sportId: 1 },
  },
  {
    name: "E7",
    method: "put",
    path: () => `/api/admin/courts/${courtId}`,
    body: { name: "Sân đổi", sportId: 1 },
  },
  {
    name: "E8",
    method: "patch",
    path: () => `/api/admin/courts/${courtId}/status`,
    body: { isActive: false },
  },
  { name: "E9", method: "get", path: () => "/api/admin/sports" },
  {
    name: "E10",
    method: "post",
    path: () => "/api/admin/sports",
    body: { name: `QA Môn ${uid()}` },
  },
  {
    name: "E11",
    method: "put",
    path: () => `/api/admin/sports/${sportId}`,
    body: { name: `QA Môn ${uid()}` },
  },
  {
    name: "E12",
    method: "patch",
    path: () => `/api/admin/sports/${sportId}/status`,
    body: { isActive: false },
  },
];

const send = (call: Call, cookie?: string) => {
  let req = request(app)[call.method](call.path());
  if (cookie) req = req.set("Cookie", cookie);
  return call.body ? req.send(call.body) : req;
};

// Ảnh chụp dữ liệu để so "dữ liệu không đổi"
const snapshot = async () => ({
  venues: await prisma.venue.count(),
  courts: await prisma.court.count(),
  sports: await prisma.sport.count(),
  venue: await prisma.venue.findUnique({ where: { id: venueId } }),
  court: await prisma.court.findUnique({ where: { id: courtId } }),
  sport: await prisma.sport.findUnique({ where: { id: sportId } }),
});

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const sport = await createSport();
  const venue = await createVenue();
  const court = await createCourt(venue.id, sport.id, { name: "Sân 1", withPrices: false });
  venueId = venue.id;
  courtId = court.id;
  sportId = sport.id;
  admin = (await createUserWithCookie(Role.ADMIN)).cookie;
  customer = (await createUserWithCookie(Role.CUSTOMER)).cookie;
  const staffUser = await createUserWithCookie(Role.STAFF);
  staff = staffUser.cookie;
  // STAFF được gán vào cụm vẫn không có quyền (TC-003, Q10)
  await prisma.staffVenue.create({ data: { userId: staffUser.user.id, venueId } });
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-001: chưa đăng nhập → 401", () => {
  it.each(calls)("$name", async (call) => {
    const before = await snapshot();
    const res = await send(call);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: "UNAUTHORIZED", message: "Bạn cần đăng nhập" });
    expect(await snapshot()).toEqual(before);
  });
});

describe("TC-002 / TC-003: CUSTOMER và STAFF → 403", () => {
  const roles = [
    ["CUSTOMER", () => customer],
    ["STAFF", () => staff],
  ] as const;
  const cases = roles.flatMap(([role, cookie]) => calls.map((call) => ({ role, cookie, call })));

  it.each(cases)("$role $call.name", async ({ cookie, call }) => {
    const before = await snapshot();
    const res = await send(call, cookie());
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
    });
    expect(res.body).not.toHaveProperty("data");
    expect(await snapshot()).toEqual(before);
  });
});

describe("TC-004: kiểm tra quyền trước validate", () => {
  it.each([
    ["post", "/api/admin/venues"],
    ["put", "/api/admin/venues/1"],
    ["post", "/api/admin/venues/1/courts"],
    ["post", "/api/admin/sports"],
  ] as const)("STAFF %s %s body {} → 403, không lộ details", async (method, path) => {
    const res = await request(app)[method](path).set("Cookie", staff).send({});
    expect(res.status).toBe(403);
    expect(res.body.error.details).toBeUndefined();
  });

  it("STAFF ?page=abc → 403; không cookie /venues/abc → 401", async () => {
    const r1 = await request(app).get("/api/admin/venues?page=abc").set("Cookie", staff);
    expect(r1.status).toBe(403);
    const r2 = await request(app).get("/api/admin/venues/abc");
    expect(r2.status).toBe(401);
  });
});

describe("TC-005, TC-006: phiên", () => {
  it("TC-005: ADMIN bị hạ xuống STAFF → 403 ngay với cookie cũ", async () => {
    const { user, cookie } = await createUserWithCookie(Role.ADMIN);
    await prisma.user.update({ where: { id: user.id }, data: { role: Role.STAFF } });
    const before = await prisma.venue.count();
    const res = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", cookie)
      .send(venueBody());
    expect(res.status).toBe(403);
    expect(await prisma.venue.count()).toBe(before);
  });

  it("TC-006: cookie giả → 401 SESSION_EXPIRED, xoá cookie", async () => {
    const before = await prisma.venue.count();
    const res = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", "access_token=abc")
      .send(venueBody());
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
    expect((res.get("Set-Cookie") ?? []).join(";")).toMatch(/access_token=;/);
    expect(await prisma.venue.count()).toBe(before);
  });
});

describe("TC-007: không có route DELETE (BR-07)", () => {
  it.each(["venues", "courts", "sports"])("DELETE /api/admin/%s/:id → 404 JSON", async (kind) => {
    const id = { venues: venueId, courts: courtId, sports: sportId }[kind];
    const res = await request(app).delete(`/api/admin/${kind}/${id}`).set("Cookie", admin);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    const counts = await snapshot();
    expect(counts.venue).not.toBeNull();
    expect(counts.court).not.toBeNull();
    expect(counts.sport).not.toBeNull();
  });
});

describe("TC-008, TC-009: :id sai hoặc quá lớn", () => {
  const paths = (id: string) =>
    [
      ["get", `/api/admin/venues/${id}`, undefined],
      ["put", `/api/admin/venues/${id}`, venueBody()],
      ["patch", `/api/admin/venues/${id}/status`, { isActive: true }],
      ["put", `/api/admin/courts/${id}`, { name: "Sân x", sportId: 1 }],
      ["patch", `/api/admin/courts/${id}/status`, { isActive: true }],
      ["put", `/api/admin/sports/${id}`, { name: "QA x" }],
      ["patch", `/api/admin/sports/${id}/status`, { isActive: true }],
    ] as const;

  it.each(["abc", "0", "-1", "1.5", "99999999999"])("id '%s' → 400", async (id) => {
    for (const [method, path, body] of paths(id)) {
      const res = await request(app)[method](path).set("Cookie", admin).send(body);
      expect(res.status, `${method} ${path}`).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
  });

  it("id 2147483647 → 404 đúng mã", async () => {
    const r1 = await request(app).get("/api/admin/venues/2147483647").set("Cookie", admin);
    expect(r1.status).toBe(404);
    expect(r1.body.error.code).toBe("VENUE_NOT_FOUND");
    const r2 = await request(app)
      .put("/api/admin/courts/2147483647")
      .set("Cookie", admin)
      .send({ name: "Sân x", sportId: sportId });
    expect(r2.body.error.code).toBe("COURT_NOT_FOUND");
    const r3 = await request(app)
      .put("/api/admin/sports/2147483647")
      .set("Cookie", admin)
      .send({ name: `QA ${uid()}` });
    expect(r3.body.error.code).toBe("SPORT_NOT_FOUND");
  });
});

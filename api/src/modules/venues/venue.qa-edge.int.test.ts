import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// Test biên QA bổ sung khi chạy test (test-cases.md, mục "Test QA bổ sung"):
// TC-QA-01..TC-QA-08. Chuẩn hoá NFC (Q-QA-07), query lặp tham số, body lạ, đổi tên song song.

let admin = "";
let sportId = 0;

const nfd = (s: string) => s.normalize("NFD");

const venueBody = (overrides: Record<string, unknown> = {}) => ({
  name: `QA Cụm ${uid()}`,
  slug: `qa-${uid()}`,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...overrides,
});

const asAdmin = {
  get: (url: string) => request(app).get(url).set("Cookie", admin),
  post: (url: string, body: object) => request(app).post(url).set("Cookie", admin).send(body),
  put: (url: string, body: object) => request(app).put(url).set("Cookie", admin).send(body),
  patch: (url: string, body: object) => request(app).patch(url).set("Cookie", admin).send(body),
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
  sportId = (await createSport()).id;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-QA-01: chuẩn hoá NFC khi lưu qua API (Q-QA-07)", () => {
  it("tên, địa chỉ, mô tả gửi dạng NFD → lưu dạng NFC; tên 150 chữ NFD vẫn 201", async () => {
    const name = "ệ".repeat(150);
    const address = "Số 12 Đường Nguyễn Thị Minh Khai, Quận 1";
    const description = "Sân có mái che, đèn chiếu sáng";
    expect(nfd(name).length).toBeGreaterThan(150);

    const res = await asAdmin.post(
      "/api/admin/venues",
      venueBody({ name: nfd(name), address: nfd(address), description: nfd(description) }),
    );
    expect(res.status).toBe(201);
    const row = await prisma.venue.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.name).toBe(name.normalize("NFC"));
    expect(row.address).toBe(address.normalize("NFC"));
    expect(row.description).toBe(description.normalize("NFC"));
  });

  it("thêm sân con 'Sân 1' dạng NFD khi đã có 'Sân 1' NFC → 409 COURT_NAME_TAKEN", async () => {
    const v = await createVenue();
    await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    const res = await asAdmin.post(`/api/admin/venues/${v.id}/courts`, {
      name: nfd("Sân 1"),
      sportId,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("COURT_NAME_TAKEN");
    expect(await prisma.court.count({ where: { venueId: v.id } })).toBe(1);
  });

  it("đổi tên sân con thành bản NFD của sân khác → 409", async () => {
    const v = await createVenue();
    await createCourt(v.id, sportId, { name: "Sân Đông", withPrices: false });
    const other = await createCourt(v.id, sportId, { name: "Sân 2", withPrices: false });
    const res = await asAdmin.put(`/api/admin/courts/${other.id}`, {
      name: nfd("Sân Đông"),
      sportId,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("COURT_NAME_TAKEN");
  });

  it("thêm môn trùng tên dạng NFD → 409 SPORT_NAME_TAKEN", async () => {
    const name = `QA Cầu lông ${uid()}`;
    await createSport({ name });
    const res = await asAdmin.post("/api/admin/sports", { name: nfd(name) });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SPORT_NAME_TAKEN");
  });
});

describe("TC-QA-02: tham số query lặp → 400, không 500", () => {
  it.each(["?q=a&q=b", "?page=1&page=2", "?pageSize=10&pageSize=20", "?status=all&status=active"])(
    "GET /api/admin/venues%s",
    async (query) => {
      const res = await asAdmin.get(`/api/admin/venues${query}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    },
  );

  it("q dạng ngoặc vuông (q[x]=1) không gây 500", async () => {
    const res = await asAdmin.get("/api/admin/venues?q[x]=1");
    expect(res.status).toBeLessThan(500);
  });
});

describe("TC-QA-03: body lạ → 4xx JSON, không 500", () => {
  it("body > 100kb → 413 PAYLOAD_TOO_LARGE", async () => {
    const res = await asAdmin.post(
      "/api/admin/venues",
      venueBody({ description: "a".repeat(150_000) }),
    );
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("Content-Type text/plain → 400, không tạo", async () => {
    const before = await prisma.venue.count();
    const res = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", admin)
      .set("Content-Type", "text/plain")
      .send(JSON.stringify(venueBody()));
    expect(res.status).toBe(400);
    expect(await prisma.venue.count()).toBe(before);
  });

  it.each([
    ["mảng JSON", "[]"],
    ["null", "null"],
    ["chuỗi", '"abc"'],
  ])("body là %s → 400", async (_label, raw) => {
    const res = await request(app)
      .post("/api/admin/sports")
      .set("Cookie", admin)
      .set("Content-Type", "application/json")
      .send(raw);
    expect(res.status).toBe(400);
  });
});

describe("TC-QA-04..TC-QA-06: đổi tên / slug song song (unique khi PUT)", () => {
  it("TC-QA-04: 2 PUT song song đổi slug 2 cụm khác nhau thành cùng một slug → 1 × 200, 1 × 409", async () => {
    const a = await createVenue();
    const b = await createVenue();
    const slug = `qa-par-put-${uid()}`;
    const put = (v: typeof a) =>
      asAdmin.put(`/api/admin/venues/${v.id}`, {
        name: v.name,
        slug,
        address: v.address,
        openTime: v.openTime,
        closeTime: v.closeTime,
      });
    const results = await Promise.all([put(a), put(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe("SLUG_TAKEN");
    expect(await prisma.venue.count({ where: { slug } })).toBe(1);
  });

  it("TC-QA-05: 2 PUT song song đổi tên 2 sân con cùng cụm thành 'Sân X' / 'sân x' → 1 × 200, 1 × 409", async () => {
    const v = await createVenue();
    const c1 = await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    const c2 = await createCourt(v.id, sportId, { name: "Sân 2", withPrices: false });
    const results = await Promise.all([
      asAdmin.put(`/api/admin/courts/${c1.id}`, { name: "Sân X", sportId }),
      asAdmin.put(`/api/admin/courts/${c2.id}`, { name: "sân x", sportId }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe("COURT_NAME_TAKEN");
  });

  it("TC-QA-06: 2 PUT song song đổi tên 2 môn thành cùng tên → 1 × 200, 1 × 409", async () => {
    const s1 = await createSport();
    const s2 = await createSport();
    const name = `QA Trùng ${uid()}`;
    const results = await Promise.all([
      asAdmin.put(`/api/admin/sports/${s1.id}`, { name }),
      asAdmin.put(`/api/admin/sports/${s2.id}`, { name: name.toUpperCase() }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe("SPORT_NAME_TAKEN");
  });
});

describe("TC-QA-07, TC-QA-08: route /status và chi tiết cụm ngừng", () => {
  it("TC-QA-07: PATCH /status kèm trường khác (name, slug) → chỉ đổi isActive", async () => {
    const v = await createVenue();
    const res = await asAdmin.patch(`/api/admin/venues/${v.id}/status`, {
      isActive: false,
      name: "QA Bị đổi",
      slug: "qa-bi-doi",
    });
    expect(res.status).toBe(200);
    const row = await prisma.venue.findUniqueOrThrow({ where: { id: v.id } });
    expect(row).toMatchObject({ name: v.name, slug: v.slug, isActive: false });
  });

  it("TC-QA-08: admin xem chi tiết cụm đang ngừng → 200, isActive false", async () => {
    const v = await createVenue({ isActive: false });
    const res = await asAdmin.get(`/api/admin/venues/${v.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: v.id, isActive: false });
  });
});

import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  cookieFor,
  createBookingRow,
  createCourt,
  createSport,
  createVenue,
  uid,
  vnTime,
} from "../../../test/venueFixtures";

// Test tích hợp cụm sân: TC-012, TC-024..TC-041, TC-050..TC-062, TC-070..TC-079, TC-083..TC-088.

let admin = "";
let customerId = 0;
let sportId = 0;

const api = {
  list: (query = "") => request(app).get(`/api/admin/venues${query}`).set("Cookie", admin),
  create: (body: object) => request(app).post("/api/admin/venues").set("Cookie", admin).send(body),
  get: (id: number) => request(app).get(`/api/admin/venues/${id}`).set("Cookie", admin),
  update: (id: number, body: object) =>
    request(app).put(`/api/admin/venues/${id}`).set("Cookie", admin).send(body),
  status: (id: number, body: object) =>
    request(app).patch(`/api/admin/venues/${id}/status`).set("Cookie", admin).send(body),
};

const body = (overrides: Record<string, unknown> = {}) => ({
  name: `QA Cụm ${uid()}`,
  slug: `qa-${uid()}`,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...overrides,
});

// Body PUT đủ trường từ dòng hiện tại
const fullBody = (
  v: { name: string; slug: string; address: string; openTime: string; closeTime: string },
  overrides: Record<string, unknown> = {},
) => ({
  name: v.name,
  slug: v.slug,
  address: v.address,
  openTime: v.openTime,
  closeTime: v.closeTime,
  ...overrides,
});

const book = (courtId: number, startAt: Date, endAt: Date, status?: BookingStatus) =>
  createBookingRow({ userId: customerId, courtId, startAt, endAt, status });

const LEAK = /P2002|Unique constraint|venues_slug_key|prisma|\bat \w/i;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const adminUser = await createUser({ role: Role.ADMIN });
  admin = await cookieFor(adminUser);
  customerId = (await createUser({ role: Role.CUSTOMER })).id;
  sportId = (await createSport()).id;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/admin/venues", () => {
  it("TC-030: 201 VenueDetail, isActive true, courts rỗng, closeTime 24:00", async () => {
    const res = await api.create(
      body({ name: "Sân Pickleball Ánh Dương", slug: `qa-anh-duong-${uid()}`, closeTime: "24:00" }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: "Sân Pickleball Ánh Dương",
      isActive: true,
      courts: [],
      upcomingBookingCount: 0,
      closeTime: "24:00",
      description: null,
    });
  });

  it("TC-012: tên 150 chữ có dấu và địa chỉ 255 chữ có dấu lưu đủ", async () => {
    const res = await api.create(body({ name: "ệ".repeat(150), address: "ệ".repeat(255) }));
    expect(res.status).toBe(201);
    const row = await prisma.venue.findUnique({ where: { id: res.body.data.id } });
    expect(row?.name).toBe("ệ".repeat(150));
    expect(row?.address).toBe("ệ".repeat(255));
  });

  it("TC-024: dữ liệu sai → 400 đủ 4 trường, không tạo", async () => {
    const before = await prisma.venue.count();
    const res = await api.create(
      body({ name: "", slug: "Sân ABC", openTime: "06:15", closeTime: "24:30" }),
    );
    expect(res.status).toBe(400);
    const fields = Object.fromEntries(
      (res.body.error.details as { field: string; message: string }[]).map((d) => [
        d.field,
        d.message,
      ]),
    );
    expect(fields).toMatchObject({
      name: "Vui lòng nhập tên cụm sân",
      slug: "Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (3–100 ký tự)",
      openTime: "Giờ mở cửa không hợp lệ (00:00–23:00, phút 00 hoặc 30)",
      closeTime: "Giờ đóng cửa không hợp lệ (01:00–24:00, phút 00 hoặc 30)",
    });
    expect(await prisma.venue.count()).toBe(before);
  });

  it("TC-025: sai kiểu và JSON hỏng → 400", async () => {
    const res = await api.create(body({ name: 123, slug: null, openTime: ["06:00"] }));
    expect(res.status).toBe(400);
    const broken = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", admin)
      .set("Content-Type", "application/json")
      .send('{"name":');
    expect(broken.status).toBe(400);
  });

  it("TC-026: bỏ isActive, id, createdAt trong body", async () => {
    const res = await api.create(body({ isActive: false, id: 999999, createdAt: "2000-01-01" }));
    expect(res.status).toBe(201);
    const row = await prisma.venue.findUnique({ where: { id: res.body.data.id } });
    expect(row?.isActive).toBe(true);
    expect(row?.id).not.toBe(999999);
    expect(Math.abs((row?.createdAt.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
  });

  it("TC-027: mô tả có <script> lưu nguyên văn", async () => {
    const description = "<script>alert(1)</script>";
    const res = await api.create(body({ description }));
    expect(res.status).toBe(201);
    expect(res.body.data.description).toBe(description);
  });

  it("TC-032 / TC-039: trùng slug (kể cả hoa) → 409 SLUG_TAKEN, không lộ lỗi kỹ thuật", async () => {
    const slug = `qa-abc-${uid()}`;
    expect((await api.create(body({ slug }))).status).toBe(201);
    for (const s of [slug, slug.toUpperCase()]) {
      const res = await api.create(body({ slug: s }));
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({
        code: "SLUG_TAKEN",
        message: "Đường dẫn này đã được dùng cho cụm sân khác",
      });
      expect(res.text).not.toMatch(LEAK);
    }
    expect(await prisma.venue.count({ where: { slug } })).toBe(1);
  });

  it("TC-035: tên được trùng", async () => {
    const name = `QA Sân Trùng ${uid()}`;
    expect((await api.create(body({ name }))).status).toBe(201);
    expect((await api.create(body({ name }))).status).toBe(201);
  });

  it("TC-036: 2 POST song song cùng slug → 1 × 201, 1 × 409", async () => {
    const slug = `qa-par-${uid()}`;
    const results = await Promise.all([api.create(body({ slug })), api.create(body({ slug }))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    results.forEach((r) => expect(r.text).not.toMatch(LEAK));
    expect(await prisma.venue.count({ where: { slug } })).toBe(1);
  });

  it("TC-037: 5 POST song song khác hoa thường / khoảng trắng → 1 × 201, 4 × 409", async () => {
    const slug = `qa-par2-${uid()}`;
    const variants = [slug, slug.toUpperCase(), ` ${slug} `, `Qa${slug.slice(2)}`, slug];
    const results = await Promise.all(variants.map((s) => api.create(body({ slug: s }))));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.venue.count({ where: { slug } })).toBe(1);
  });
});

describe("GET / PUT /api/admin/venues/:id", () => {
  it("TC-031: PUT cập nhật mọi trường, isActive giữ nguyên", async () => {
    const v = await createVenue();
    const res = await api.update(
      v.id,
      body({
        name: "QA Tên mới",
        address: "Địa chỉ mới",
        description: "Mô tả",
        openTime: "05:30",
        closeTime: "24:00",
      }),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: "QA Tên mới",
      address: "Địa chỉ mới",
      description: "Mô tả",
      openTime: "05:30",
      closeTime: "24:00",
      isActive: true,
    });
    const row = await prisma.venue.findUnique({ where: { id: v.id } });
    expect(row?.name).toBe("QA Tên mới");
  });

  it("TC-033: PUT đổi slug sang slug cụm khác → 409, B giữ nguyên", async () => {
    const a = await createVenue();
    const b = await createVenue();
    const res = await api.update(b.id, fullBody(b, { slug: a.slug.toUpperCase(), name: "QA đổi" }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SLUG_TAKEN");
    expect(await prisma.venue.findUnique({ where: { id: b.id } })).toEqual(b);
  });

  it("TC-034: giữ slug của chính mình (kể cả viết hoa) → 200", async () => {
    const a = await createVenue();
    expect((await api.update(a.id, fullBody(a))).status).toBe(200);
    const res = await api.update(a.id, fullBody(a, { slug: a.slug.toUpperCase() }));
    expect(res.status).toBe(200);
    expect(res.body.data.slug).toBe(a.slug);
  });

  it("TC-038: mã không tồn tại → 404 VENUE_NOT_FOUND, không tạo", async () => {
    const before = await prisma.venue.count();
    for (const res of [await api.update(999999, body()), await api.get(999999)]) {
      expect(res.status).toBe(404);
      expect(res.body.error).toEqual({
        code: "VENUE_NOT_FOUND",
        message: "Không tìm thấy cụm sân",
      });
    }
    expect(await prisma.venue.count()).toBe(before);
  });

  it("TC-041: chi tiết đếm đơn sắp tới, hasBookings, sport", async () => {
    const v = await createVenue();
    const c1 = await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    const c2 = await createCourt(v.id, sportId, { name: "Sân 2", withPrices: false });
    await book(c1.id, vnTime(1, 18), vnTime(1, 19));
    await book(c1.id, vnTime(-1, 18), vnTime(-1, 19));
    await book(c2.id, vnTime(1, 18), vnTime(1, 19), BookingStatus.CANCELLED);

    const res = await api.get(v.id);
    expect(res.status).toBe(200);
    expect(res.body.data.upcomingBookingCount).toBe(1);
    const [s1, s2] = res.body.data.courts;
    expect(s1).toMatchObject({
      name: "Sân 1",
      upcomingBookingCount: 1,
      hasBookings: true,
      sport: { id: sportId, name: expect.any(String), isActive: true },
      venueActive: true,
      bookable: true,
    });
    expect(s2).toMatchObject({ name: "Sân 2", upcomingBookingCount: 0, hasBookings: false });
  });
});

describe("GET /api/admin/venues – lọc, tìm, phân trang", () => {
  let tag = "";
  beforeEach(() => {
    tag = uid();
  });

  it("TC-050: sắp A→Z theo collation, đủ trường", async () => {
    for (const n of ["Bình", "Ánh", "Cường"]) await createVenue({ name: `QA ${tag} ${n}` });
    const res = await api.list(`?q=QA ${tag}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((v: { name: string }) => v.name)).toEqual([
      `QA ${tag} Ánh`,
      `QA ${tag} Bình`,
      `QA ${tag} Cường`,
    ]);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(
      [
        "activeCourtCount",
        "address",
        "closeTime",
        "courtCount",
        // ảnh cụm sân (ui-polish design-api.md)
        "coverImage",
        "gallery",
        "id",
        "isActive",
        "name",
        "openTime",
        "slug",
      ].sort(),
    );
  });

  it("TC-051: trùng tên sắp theo id, ổn định", async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await createVenue({ name: `QA Trùng ${tag}` })).id);
    const r1 = await api.list(`?q=${tag}`);
    const r2 = await api.list(`?q=${tag}`);
    expect(r1.body.data.map((v: { id: number }) => v.id)).toEqual(ids);
    expect(r2.body.data).toEqual(r1.body.data);
  });

  it("TC-052: đếm sân con theo cờ sân con (Q-QA-04)", async () => {
    const inactiveSport = await createSport({ isActive: false });
    const a = await createVenue({ name: `QA ${tag} A` });
    await createVenue({ name: `QA ${tag} B` });
    await createCourt(a.id, sportId, { name: "Sân 1", withPrices: false });
    await createCourt(a.id, inactiveSport.id, { name: "Sân 2", withPrices: false });
    await createCourt(a.id, sportId, { name: "Sân 3", isActive: false, withPrices: false });
    const res = await api.list(`?q=${tag}`);
    expect(
      res.body.data.map((v: { courtCount: number; activeCourtCount: number }) => [
        v.courtCount,
        v.activeCourtCount,
      ]),
    ).toEqual([
      [3, 2],
      [0, 0],
    ]);
  });

  it("TC-053: lọc trạng thái, mặc định all", async () => {
    await createVenue({ name: `QA ${tag} 1` });
    await createVenue({ name: `QA ${tag} 2` });
    await createVenue({ name: `QA ${tag} 3`, isActive: false });
    const count = async (s: string) => (await api.list(`?q=${tag}${s}`)).body.data.length;
    expect(await count("&status=active")).toBe(2);
    expect(await count("&status=inactive")).toBe(1);
    expect(await count("&status=all")).toBe(3);
    expect(await count("")).toBe(3);
  });

  it("TC-054: status sai → 400", async () => {
    expect((await api.list("?status=foo")).status).toBe(400);
    expect((await api.list("?status=ACTIVE")).status).toBe(400);
  });

  it("TC-055: tìm theo tên hoặc slug, không phân biệt hoa thường, trim", async () => {
    await createVenue({ name: `QA Sao Mai ${tag}`, slug: `qa-clb-sao-mai-${tag}` });
    for (const q of ["sao mai", "SAO MAI", "clb-sao", "  sao mai  "]) {
      const res = await api.list(`?q=${encodeURIComponent(q)}&pageSize=50`);
      expect(
        res.body.data.some((v: { slug: string }) => v.slug === `qa-clb-sao-mai-${tag}`),
        q,
      ).toBe(true);
    }
  });

  it("TC-056 / TC-057: % và _ là ký tự thường", async () => {
    await createVenue({ name: `QA Giảm 50% tối ${tag}` });
    await createVenue({ name: `QA Sân 500 chỗ ${tag}` });
    await createVenue({ name: `QA a_b ${tag}` });
    await createVenue({ name: `QA axb ${tag}` });
    const names = async (q: string) =>
      (await api.list(`?q=${encodeURIComponent(q)}&pageSize=50`)).body.data
        .map((v: { name: string }) => v.name)
        .filter((n: string) => n.endsWith(tag));
    expect(await names("50%")).toEqual([`QA Giảm 50% tối ${tag}`]);
    expect(await names("a_b")).toEqual([`QA a_b ${tag}`]);
  });

  it("TC-058: ký tự đặc biệt không gây 500", async () => {
    for (const q of ["\\", "'", "%%", "<script>"]) {
      const res = await api.list(`?q=${encodeURIComponent(q)}`);
      expect(res.status, q).toBe(200);
    }
  });

  it("TC-059: q 100 ký tự → 200, 101 → 400", async () => {
    expect((await api.list(`?q=${"a".repeat(100)}`)).status).toBe(200);
    expect((await api.list(`?q=${"a".repeat(101)}`)).status).toBe(400);
  });

  it("TC-060: collation coi â = a (tìm 'san' ra 'Sân')", async () => {
    await createVenue({ name: `QA Sân Đông ${tag}` });
    for (const q of [`sân đông ${tag}`, `san đông ${tag}`]) {
      expect((await api.list(`?q=${encodeURIComponent(q)}`)).body.data.length, q).toBe(1);
    }
  });

  it("TC-061: phân trang 20 / trang", async () => {
    for (let i = 0; i < 25; i++)
      await createVenue({ name: `QA pg ${tag} ${String(i).padStart(2, "0")}` });
    const p1 = await api.list(`?q=pg ${tag}&page=1`);
    const p2 = await api.list(`?q=pg ${tag}&page=2`);
    const p3 = await api.list(`?q=pg ${tag}&page=3`);
    expect(p1.body.data).toHaveLength(20);
    expect(p1.body.meta).toEqual({ page: 1, pageSize: 20, total: 25, totalPages: 2 });
    expect(p2.body.data).toHaveLength(5);
    const ids1 = new Set(p1.body.data.map((v: { id: number }) => v.id));
    expect(p2.body.data.some((v: { id: number }) => ids1.has(v.id))).toBe(false);
    expect(p3.body.data).toEqual([]);
    expect(p3.body.meta).toMatchObject({ total: 25, totalPages: 2 });
  });

  it("TC-062: biên pageSize / page", async () => {
    expect((await api.list("?pageSize=1")).body.data).toHaveLength(1);
    expect((await api.list("?pageSize=50")).status).toBe(200);
    for (const q of ["pageSize=0", "pageSize=51", "page=0", "page=-1", "page=abc", "page=1.5"]) {
      expect((await api.list(`?${q}`)).status, q).toBe(400);
    }
  });
});

describe("PATCH /api/admin/venues/:id/status", () => {
  it("TC-070: ngừng cụm không có đơn, cờ sân con giữ nguyên", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const res = await api.status(v.id, { isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: v.id, isActive: false, upcomingBookingCount: 0 });
    expect((await prisma.venue.findUnique({ where: { id: v.id } }))?.isActive).toBe(false);
    expect((await prisma.court.findUnique({ where: { id: c.id } }))?.isActive).toBe(true);
  });

  it("TC-071 / TC-072: đếm đúng đơn sắp tới, không đổi trạng thái đơn", async () => {
    const v = await createVenue();
    const other = await createVenue();
    const c1 = await createCourt(v.id, sportId, { withPrices: false });
    const c2 = await createCourt(v.id, sportId, { withPrices: false });
    const co = await createCourt(other.id, sportId, { withPrices: false });
    const now = Date.now();
    const bookings = [
      await book(c1.id, vnTime(1, 18), vnTime(1, 19)),
      await book(c2.id, vnTime(1, 18), vnTime(1, 19), BookingStatus.PENDING),
      await book(c1.id, vnTime(1, 20), vnTime(1, 21), BookingStatus.CANCELLED),
      await book(c1.id, vnTime(-1, 18), vnTime(-1, 19)),
      await book(c2.id, new Date(now - 30 * 60_000), new Date(now + 30 * 60_000)),
      await book(co.id, vnTime(1, 18), vnTime(1, 19)),
      await book(c1.id, new Date(now + 2 * 60_000), new Date(now + 62 * 60_000)),
      await book(c1.id, new Date(now - 60_000), new Date(now + 59 * 60_000), BookingStatus.PENDING),
    ];
    const res = await api.status(v.id, { isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data.upcomingBookingCount).toBe(3);
    for (const b of bookings) {
      expect((await prisma.booking.findUnique({ where: { id: b.id } }))?.status).toBe(b.status);
    }
  });

  it("TC-073: tính cả đơn của sân con đã ngừng (Q-QA-05)", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { isActive: false, withPrices: false });
    await book(c.id, vnTime(1, 18), vnTime(1, 19));
    expect((await api.status(v.id, { isActive: false })).body.data.upcomingBookingCount).toBe(1);
  });

  it("TC-074 / TC-075: sân con giữ trạng thái riêng; idempotent", async () => {
    const v = await createVenue();
    const s1 = await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    const s2 = await createCourt(v.id, sportId, {
      name: "Sân 2",
      isActive: false,
      withPrices: false,
    });
    for (const isActive of [false, false, true, true]) {
      const res = await api.status(v.id, { isActive });
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(isActive);
      expect((await prisma.court.findUnique({ where: { id: s1.id } }))?.isActive).toBe(true);
      expect((await prisma.court.findUnique({ where: { id: s2.id } }))?.isActive).toBe(false);
    }
  });

  it("TC-076: body sai → 400, trạng thái không đổi", async () => {
    const v = await createVenue();
    for (const b of [{}, { isActive: "false" }, { isActive: 0 }, { isActive: null }]) {
      expect((await api.status(v.id, b)).status).toBe(400);
    }
    expect((await prisma.venue.findUnique({ where: { id: v.id } }))?.isActive).toBe(true);
  });

  it("TC-077: không tồn tại → 404", async () => {
    const res = await api.status(999999, { isActive: false });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("VENUE_NOT_FOUND");
  });

  it("TC-078 / TC-079: PUT không đổi isActive", async () => {
    const a = await createVenue();
    expect((await api.update(a.id, fullBody(a, { isActive: false }))).body.data.isActive).toBe(
      true,
    );
    const b = await createVenue({ isActive: false });
    const res = await api.update(b.id, fullBody(b, { name: "QA sửa khi ngừng" }));
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });
});

describe("PUT đổi giờ mở cửa khi có đơn ngoài khung (BR-05)", () => {
  const setup = async () => {
    const v = await createVenue({ openTime: "06:00", closeTime: "23:00" });
    const c = await createCourt(v.id, sportId, { withPrices: false });
    return { v, c };
  };

  it("TC-083: 409 HOURS_CONFLICT_BOOKINGS, không lưu trường nào", async () => {
    const { v, c } = await setup();
    await book(c.id, vnTime(1, 6), vnTime(1, 7));
    const res = await api.update(
      v.id,
      fullBody(v, { openTime: "07:00", name: "QA không lưu", slug: `qa-khong-luu-${uid()}` }),
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: "HOURS_CONFLICT_BOOKINGS",
      details: { count: 1 },
    });
    expect(await prisma.venue.findUnique({ where: { id: v.id } })).toEqual(v);
  });

  it("TC-084: confirmOutsideHours true → 200, đơn giữ nguyên", async () => {
    const { v, c } = await setup();
    const b = await book(c.id, vnTime(1, 6), vnTime(1, 7));
    const res = await api.update(
      v.id,
      fullBody(v, { openTime: "07:00", confirmOutsideHours: true }),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ openTime: "07:00", closeTime: "23:00" });
    expect(await prisma.booking.findUnique({ where: { id: b.id } })).toEqual(b);
  });

  it("TC-085: đơn huỷ và đơn đã qua không tính", async () => {
    const { v, c } = await setup();
    await book(c.id, vnTime(1, 6), vnTime(1, 7), BookingStatus.CANCELLED);
    await book(c.id, vnTime(-1, 6), vnTime(-1, 7));
    expect((await api.update(v.id, fullBody(v, { openTime: "07:00" }))).status).toBe(200);
  });

  it("TC-086: giờ không đổi → không kiểm tra", async () => {
    const { v, c } = await setup();
    await book(c.id, vnTime(1, 6), vnTime(1, 7));
    // Dữ liệu khiến đơn "ngoài khung" chỉ khi giờ đổi; ở đây giữ giờ, chỉ đổi tên
    expect((await api.update(v.id, fullBody(v, { name: "QA đổi tên" }))).status).toBe(200);
  });

  it("TC-087: mở rộng giờ → 200", async () => {
    const { v, c } = await setup();
    await book(c.id, vnTime(1, 6), vnTime(1, 7));
    expect(
      (await api.update(v.id, fullBody(v, { openTime: "05:00", closeTime: "24:00" }))).status,
    ).toBe(200);
  });

  it("TC-088: đơn của cụm khác không tính", async () => {
    const { v } = await setup();
    const other = await setup();
    await book(other.c.id, vnTime(1, 6), vnTime(1, 7));
    expect((await api.update(v.id, fullBody(v, { openTime: "07:00" }))).status).toBe(200);
  });
});

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { VENUE_IMAGE_MESSAGES as MSG } from "../../lib/venueImages";
import { ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createUserWithCookie,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// Ảnh cụm sân (ui-polish design-api.md): validate key ở API admin, trả coverImage / gallery ở API
// admin và công khai, migration venue_images chỉ thêm 2 cột. Cần MySQL test.

let admin = "";
let customer = "";
let sportId = 0;

const api = {
  list: (query = "") => request(app).get(`/api/admin/venues${query}`).set("Cookie", admin),
  create: (body: object, cookie = admin) =>
    request(app).post("/api/admin/venues").set("Cookie", cookie).send(body),
  get: (id: number) => request(app).get(`/api/admin/venues/${id}`).set("Cookie", admin),
  update: (id: number, body: object) =>
    request(app).put(`/api/admin/venues/${id}`).set("Cookie", admin).send(body),
};

const body = (overrides: Record<string, unknown> = {}) => ({
  name: `QA Ảnh ${uid()}`,
  slug: `qa-img-${uid()}`,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...overrides,
});

const putBody = (v: { name: string; slug: string }, overrides: Record<string, unknown> = {}) => ({
  name: v.name,
  slug: v.slug,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...overrides,
});

const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as Array<{ field: string; message: string }>;

const imagesInDb = async (id: number) =>
  prisma.venue.findUniqueOrThrow({ where: { id }, select: { coverImage: true, gallery: true } });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = (await createUserWithCookie(Role.ADMIN)).cookie;
  customer = (await createUserWithCookie(Role.CUSTOMER)).cookie;
  sportId = (await createSport()).id;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/admin/venues – ảnh", () => {
  it("201: lưu và trả coverImage + gallery (key)", async () => {
    const res = await api.create(
      body({ coverImage: "football-1", gallery: ["football-2", "badminton-3"] }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      coverImage: "football-1",
      gallery: ["football-2", "badminton-3"],
    });
    expect(await imagesInDb(res.body.data.id)).toEqual({
      coverImage: "football-1",
      gallery: ["football-2", "badminton-3"],
    });
  });

  it("201: không gửi ảnh → coverImage null, gallery []", async () => {
    const res = await api.create(body());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ coverImage: null, gallery: [] });
  });

  it.each<[string, Record<string, unknown>, string, string]>([
    ["ảnh bìa ngoài thư viện", { coverImage: "tennis-1" }, "coverImage", MSG.coverInvalid],
    ["ảnh bìa là URL", { coverImage: "https://x.test/a.webp" }, "coverImage", MSG.coverInvalid],
    ["ảnh bìa sai kiểu", { coverImage: 1 }, "coverImage", MSG.coverInvalid],
    [
      "bộ ảnh có key lạ",
      { gallery: ["football-1", "golf-1"] },
      "gallery.1",
      MSG.galleryItemInvalid,
    ],
    ["bộ ảnh không phải mảng", { gallery: "football-1" }, "gallery", MSG.galleryInvalid],
    [
      "bộ ảnh 5 ảnh",
      { gallery: ["football-1", "football-2", "football-3", "football-4", "football-5"] },
      "gallery",
      MSG.galleryTooMany,
    ],
    ["bộ ảnh trùng", { gallery: ["football-1", "football-1"] }, "gallery", MSG.galleryDuplicate],
    [
      "bộ ảnh chứa ảnh bìa",
      { coverImage: "football-1", gallery: ["football-1"] },
      "gallery",
      MSG.galleryHasCover,
    ],
  ])("400 %s, không tạo", async (_name, overrides, field, message) => {
    const b = body(overrides);
    const res = await api.create(b);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(detailsOf(res)).toContainEqual({ field, message });
    expect(await prisma.venue.count({ where: { slug: b.slug } })).toBe(0);
  });

  it("401 chưa đăng nhập, 403 khách hàng – kể cả khi gửi ảnh", async () => {
    const b = body({ coverImage: "football-1" });
    expect((await request(app).post("/api/admin/venues").send(b)).status).toBe(401);
    expect((await api.create(b, customer)).status).toBe(403);
    expect(await prisma.venue.count({ where: { slug: b.slug } })).toBe(0);
  });
});

describe("PUT /api/admin/venues/:id – ảnh", () => {
  const seeded = async () => {
    const res = await api.create(
      body({ coverImage: "pickleball-1", gallery: ["pickleball-2", "pickleball-3"] }),
    );
    return res.body.data as { id: number; name: string; slug: string };
  };

  it("không gửi trường ảnh → giữ nguyên ảnh đang lưu", async () => {
    const v = await seeded();
    const res = await api.update(v.id, putBody(v, { name: `${v.name} mới` }));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      coverImage: "pickleball-1",
      gallery: ["pickleball-2", "pickleball-3"],
    });
  });

  it("đổi ảnh; null bỏ ảnh bìa, [] bỏ bộ ảnh", async () => {
    const v = await seeded();
    const changed = await api.update(
      v.id,
      putBody(v, { coverImage: "badminton-1", gallery: ["badminton-2"] }),
    );
    expect(changed.body.data).toMatchObject({
      coverImage: "badminton-1",
      gallery: ["badminton-2"],
    });

    const cleared = await api.update(v.id, putBody(v, { coverImage: null, gallery: [] }));
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({ coverImage: null, gallery: [] });
    expect(await imagesInDb(v.id)).toEqual({ coverImage: null, gallery: [] });
  });

  it("400 khi chỉ đổi ảnh bìa thành ảnh đang có trong bộ ảnh đã lưu; không đổi gì", async () => {
    const v = await seeded();
    const res = await api.update(
      v.id,
      putBody(v, { name: "QA Không đổi", coverImage: "pickleball-2" }),
    );
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "gallery", message: MSG.galleryHasCover }]);
    const row = await prisma.venue.findUniqueOrThrow({ where: { id: v.id } });
    expect(row.name).toBe(v.name);
    expect(row.coverImage).toBe("pickleball-1");
  });

  it("400 khi chỉ gửi bộ ảnh chứa ảnh bìa đã lưu", async () => {
    const v = await seeded();
    const res = await api.update(v.id, putBody(v, { gallery: ["pickleball-1"] }));
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "gallery", message: MSG.galleryHasCover }]);
  });

  it("đổi ảnh bìa sang ảnh trong bộ ảnh hợp lệ khi gửi kèm bộ ảnh mới", async () => {
    const v = await seeded();
    const res = await api.update(
      v.id,
      putBody(v, { coverImage: "pickleball-2", gallery: ["pickleball-1"] }),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ coverImage: "pickleball-2", gallery: ["pickleball-1"] });
  });

  it("400 key lạ khi sửa", async () => {
    const v = await seeded();
    const res = await api.update(v.id, putBody(v, { coverImage: "football-9" }));
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toContainEqual({ field: "coverImage", message: MSG.coverInvalid });
  });
});

describe("GET admin + công khai trả coverImage / gallery", () => {
  it("admin danh sách, chi tiết; công khai /api/venues, /api/venues/:slug", async () => {
    const tag = uid();
    const v = await createVenue({ name: `QA Ảnh công khai ${tag}` });
    await createCourt(v.id, sportId);
    await prisma.venue.update({
      where: { id: v.id },
      data: { coverImage: "badminton-4", gallery: ["badminton-5", "football-3", "pickleball-4"] },
    });
    const expected = {
      coverImage: "badminton-4",
      gallery: ["badminton-5", "football-3", "pickleball-4"],
    };

    const list = await api.list(`?q=${encodeURIComponent(tag)}`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject(expected);
    expect((await api.get(v.id)).body.data).toMatchObject(expected);

    const pub = await request(app).get("/api/venues").query({ q: tag });
    expect(pub.status).toBe(200);
    expect(pub.body.data[0]).toMatchObject({ id: v.id, ...expected });
    const detail = await request(app).get(`/api/venues/${v.slug}`);
    expect(detail.body.data).toMatchObject(expected);
  });

  it("dữ liệu DB lạ (key cũ, JSON không phải mảng) → trả null / [] thay vì lỗi", async () => {
    const tag = uid();
    const v = await createVenue({ name: `QA Ảnh lạ ${tag}` });
    await createCourt(v.id, sportId);
    await prisma.venue.update({
      where: { id: v.id },
      data: { coverImage: "old-key", gallery: { not: "array" } },
    });
    const pub = await request(app).get("/api/venues").query({ q: tag });
    expect(pub.body.data[0]).toMatchObject({ coverImage: null, gallery: [] });
    expect((await api.get(v.id)).body.data).toMatchObject({ coverImage: null, gallery: [] });
  });
});

describe("migration venue_images", () => {
  it("2 cột NULL đúng kiểu; SQL chỉ ADD COLUMN, không đụng khoá / index", async () => {
    const cols = await prisma.$queryRaw<
      Array<{ name: string; type: string; nullable: string }>
    >`SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues'
        AND COLUMN_NAME IN ('cover_image', 'gallery') ORDER BY COLUMN_NAME`;
    expect(cols).toEqual([
      { name: "cover_image", type: "varchar(40)", nullable: "YES" },
      { name: "gallery", type: "json", nullable: "YES" },
    ]);

    const dir = path.resolve(__dirname, "../../../prisma/migrations");
    const folder = readdirSync(dir).find((f) => f.endsWith("_venue_images"));
    expect(folder).toBeDefined();
    const sql = readFileSync(path.join(dir, folder!, "migration.sql"), "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(sql.match(/ADD COLUMN/g)).toHaveLength(2);
    expect(sql).not.toMatch(/INDEX|DROP|FOREIGN KEY|REFERENCES|MODIFY|PRIMARY/i);
  });

  it("index của venues không đổi", async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string; col: string }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const map: Record<string, string[]> = {};
    for (const r of rows) (map[r.name] ??= []).push(r.col);
    expect(map).toEqual({
      PRIMARY: ["id"],
      venues_is_active_name_idx: ["is_active", "name"],
      venues_slug_key: ["slug"],
    });
  });
});

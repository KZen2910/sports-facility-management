import { readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { MediaStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createAsset } from "../../../test/mediaFixtures";
import {
  cleanupVenueData,
  createCourt as createVenueCourt,
  createSport,
  createUserWithCookie,
  createVenue,
} from "../../../test/venueFixtures";

// media-upload TC-749..753: đọc ảnh, ghép với media_assets, đếm câu SQL (không N+1), không lộ cột nội bộ.
const { queries } = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push(e.query);
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

let admin: Awaited<ReturnType<typeof createUserWithCookie>>;
let sportId = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createUserWithCookie(Role.ADMIN);
  sportId = (await createSport()).id;
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const venueWith = async (columns: { coverImage?: string | null; gallery?: unknown }) => {
  const v = await createVenue();
  await createVenueCourt(v.id, sportId);
  await prisma.venue.update({
    where: { id: v.id },
    data: {
      coverImage: columns.coverImage ?? null,
      gallery: (columns.gallery ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  return v;
};
const publicVenue = async (slug: string) => {
  const res = await request(app).get(`/api/venues/${slug}`);
  expect(res.status).toBe(200);
  return res.body.data;
};
const adminVenue = async (id: number) => {
  const res = await request(app).get(`/api/admin/venues/${id}`).set("Cookie", admin.cookie);
  expect(res.status).toBe(200);
  return res.body.data;
};

describe("TC-749: ảnh không còn dùng được → bỏ, không 500", () => {
  it("bìa m:999 → null; gallery bỏ DETACHED / DELETING / cụm khác, giữ ảnh mẫu", async () => {
    const other = await createVenue();
    const detached = await createAsset({
      uploadedById: admin.user.id,
      status: MediaStatus.DETACHED,
    });
    const deleting = await createAsset({
      uploadedById: admin.user.id,
      status: MediaStatus.DELETING,
    });
    const foreign = await createAsset({
      uploadedById: admin.user.id,
      status: MediaStatus.ATTACHED,
      ownerId: other.id,
    });
    const v = await venueWith({
      coverImage: "m:999999",
      gallery: [`m:${detached.id}`, `m:${deleting.id}`, `m:${foreign.id}`, "football-2"],
    });
    for (const data of [await publicVenue(v.slug), await adminVenue(v.id)]) {
      expect(data.coverImage).toBeNull();
      expect(data.gallery).toEqual(["football-2"]);
    }
    const list = await request(app).get(`/api/venues?q=${encodeURIComponent(v.name)}`);
    expect(list.status).toBe(200);
    const card = list.body.data.find((c: { slug: string }) => c.slug === v.slug);
    expect(card.coverImage).toBeNull();
    expect(card.gallery).toEqual(["football-2"]);
  });
});

describe("TC-750: dữ liệu rác trong cột", () => {
  it("giữ phần hợp lệ, tối đa 4, không trùng, bỏ bìa khỏi bộ ảnh", async () => {
    const a = await createAsset({ uploadedById: admin.user.id });
    const v = await venueWith({ coverImage: "../x" });
    await prisma.mediaAsset.update({
      where: { id: a.id },
      data: { status: MediaStatus.ATTACHED, ownerId: v.id },
    });
    await prisma.venue.update({
      where: { id: v.id },
      data: {
        coverImage: `m:${a.id}`,
        gallery: [
          "m:abc",
          "m:-1",
          "../x",
          "football-99",
          "football-1",
          "football-1",
          `m:${a.id}`,
          "football-2",
          "football-3",
          "football-4",
          "football-5",
        ],
      },
    });
    const data = await publicVenue(v.slug);
    expect(data.coverImage).toMatchObject({ mediaId: a.id });
    expect(data.gallery).toEqual(["football-1", "football-2", "football-3", "football-4"]);
  });
});

describe("TC-751: chỉ thêm 1 câu truy vấn media_assets cho cả danh sách", () => {
  it("20 cụm có ảnh tải lên (12 / trang công khai, 20 / trang admin) → đúng 1 câu SELECT media_assets", async () => {
    const tag = `qa-listimg-${Date.now().toString(36)}`;
    const slugs: string[] = [];
    for (let i = 0; i < 20; i++) {
      const v = await createVenue({ name: `QA ${tag} ${i}`, slug: `${tag}-${i}` });
      await createVenueCourt(v.id, sportId);
      const m = await createAsset({
        uploadedById: admin.user.id,
        status: MediaStatus.ATTACHED,
        ownerId: v.id,
      });
      await prisma.venue.update({
        where: { id: v.id },
        data: { coverImage: `m:${m.id}`, gallery: ["football-1"] },
      });
      slugs.push(v.slug);
    }
    queries.length = 0;
    const res = await request(app).get(`/api/venues?q=${tag}&pageSize=12`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(12);
    expect(res.body.data[0].coverImage).toMatchObject({ mediaId: expect.any(Number) });
    const mediaQueries = queries.filter((q) => /from\s+(?:`[^`]+`\.)?`media_assets`/i.test(q));
    expect(mediaQueries).toHaveLength(1);

    queries.length = 0;
    const admin1 = await request(app)
      .get(`/api/admin/venues?q=${tag}&pageSize=20`)
      .set("Cookie", admin.cookie);
    expect(admin1.status).toBe(200);
    expect(queries.filter((q) => /from\s+(?:`[^`]+`\.)?`media_assets`/i.test(q))).toHaveLength(1);
  });

  it("dữ liệu cũ chỉ ảnh mẫu → KHÔNG thêm câu media_assets nào", async () => {
    const v = await venueWith({ coverImage: "football-1", gallery: ["football-2"] });
    queries.length = 0;
    await publicVenue(v.slug);
    expect(queries.filter((q) => /`media_assets`/i.test(q))).toHaveLength(0);
  });
});

describe("TC-752, TC-753: URL dựng từ cột url; không lộ trường nội bộ", () => {
  it("response công khai chỉ có mediaId, url, width, height, alt", async () => {
    const v = await venueWith({});
    const m = await createAsset({
      uploadedById: admin.user.id,
      status: MediaStatus.ATTACHED,
      ownerId: v.id,
      alt: "Sân đẹp",
    });
    await prisma.venue.update({ where: { id: v.id }, data: { coverImage: `m:${m.id}` } });
    const data = await publicVenue(v.slug);
    expect(Object.keys(data.coverImage).sort()).toEqual(
      ["alt", "height", "mediaId", "url", "width"].sort(),
    );
    expect(data.coverImage.url).toContain("c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto");
    expect(data.coverImage.alt).toBe("Sân đẹp");
    const text = JSON.stringify(data);
    for (const hidden of [
      "storageKey",
      "storage_key",
      "provider",
      "uploadedBy",
      "ownerId",
      "status",
    ]) {
      expect(text).not.toContain(hidden);
    }
    // Ảnh đã có vẫn hiện khi không có ImageStorage: đường đọc không phụ thuộc lớp lưu ảnh
    const src = readFileSync(path.resolve(__dirname, "../../lib/venueImages.ts"), "utf8");
    expect(src).not.toMatch(/from "\.\/media(\/imageStorage|\/index)?"/);
  });
});

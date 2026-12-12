import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { MediaStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createAsset } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie, createVenue } from "../../../test/venueFixtures";

// media-upload TC-742..745: lưu cụm song song với ảnh (khoá venues → media_assets theo id tăng). Cần MySQL test.

type Session = Awaited<ReturnType<typeof createUserWithCookie>>;
let adminA: Session;
let adminB: Session;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  adminA = await createUserWithCookie(Role.ADMIN);
  adminB = await createUserWithCookie(Role.ADMIN);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const put = (v: { id: number; name: string; slug: string }, extra: object, who = adminA) =>
  request(app)
    .put(`/api/admin/venues/${v.id}`)
    .set("Cookie", who.cookie)
    .send({
      name: v.name,
      slug: v.slug,
      address: "12 Lê Lợi, Q1",
      openTime: "06:00",
      closeTime: "23:00",
      ...extra,
    })
    .then((r) => r);
const pending = (who = adminA) => createAsset({ uploadedById: who.user.id });
const asset = (id: number) => prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
const columns = (id: number) =>
  prisma.venue.findUniqueOrThrow({ where: { id }, select: { coverImage: true, gallery: true } });

// Mọi "m:<id>" trong cột ↔ ảnh ATTACHED đúng cụm; không ảnh nào ATTACHED mà thiếu trong cột
const assertConsistent = async (venueId: number, mediaIds: number[]) => {
  const col = await columns(venueId);
  const refs = [col.coverImage, ...((col.gallery as string[] | null) ?? [])].filter(
    (r): r is string => typeof r === "string" && r.startsWith("m:"),
  );
  expect(new Set(refs).size).toBe(refs.length);
  for (const id of mediaIds) {
    const row = await asset(id);
    if (refs.includes(`m:${id}`)) {
      expect([row.status, row.ownerId]).toEqual([MediaStatus.ATTACHED, venueId]);
    } else {
      // không có trong cột của cụm này thì không được ATTACHED vào cụm này
      expect(row.status === MediaStatus.ATTACHED && row.ownerId === venueId).toBe(false);
    }
  }
};

describe("TC-742: hai cụm cùng gắn một ảnh PENDING", () => {
  it("20 vòng: đúng một 200 và một 400; ảnh về đúng một cụm; không 500", async () => {
    const x = await createVenue();
    const y = await createVenue();
    for (let i = 0; i < 20; i++) {
      const m = await pending();
      const [rx, ry] = await Promise.all([
        put(x, { gallery: [{ mediaId: m.id }] }),
        put(y, { gallery: [{ mediaId: m.id }] }),
      ]);
      expect([rx.status, ry.status].sort(), JSON.stringify([rx.body, ry.body])).toEqual([200, 400]);
      const winner = rx.status === 200 ? x : y;
      const loser = rx.status === 200 ? y : x;
      expect((await asset(m.id)).ownerId).toBe(winner.id);
      expect((await columns(loser.id)).gallery ?? []).not.toContain(`m:${m.id}`);
      // dọn để vòng sau cả hai cụm trống
      await put(x, { gallery: [] });
      await put(y, { gallery: [] });
    }
  }, 60_000);
});

describe("TC-743: hai cụm gắn cùng 2 ảnh theo thứ tự ngược → không deadlock", () => {
  it("20 vòng: không 500, mỗi ảnh về đúng một cụm, cột khớp media_assets", async () => {
    const x = await createVenue();
    const y = await createVenue();
    for (let i = 0; i < 20; i++) {
      const [m1, m2] = [await pending(), await pending()];
      const [rx, ry] = await Promise.all([
        put(x, { gallery: [{ mediaId: m1.id }, { mediaId: m2.id }] }),
        put(y, { gallery: [{ mediaId: m2.id }, { mediaId: m1.id }] }),
      ]);
      expect(rx.status, JSON.stringify(rx.body)).toBeLessThan(500);
      expect(ry.status, JSON.stringify(ry.body)).toBeLessThan(500);
      expect([rx.status, ry.status]).toContain(200);
      await assertConsistent(x.id, [m1.id, m2.id]);
      await assertConsistent(y.id, [m1.id, m2.id]);
      await put(x, { gallery: [] });
      await put(y, { gallery: [] });
    }
  }, 60_000);
});

describe("TC-744: hai quản lý sửa cùng một cụm", () => {
  it("20 vòng: cả hai 200, lần sau ghi đè, cột khớp media_assets", async () => {
    const v = await createVenue();
    const [a, b] = [await pending(), await pending()];
    await put(v, { gallery: [{ mediaId: a.id }, { mediaId: b.id }] });
    for (let i = 0; i < 20; i++) {
      const [c, d] = [await pending(adminA), await pending(adminB)];
      const [r1, r2] = await Promise.all([
        put(v, { gallery: [{ mediaId: a.id }, { mediaId: c.id }] }, adminA),
        put(v, { gallery: [{ mediaId: b.id }, { mediaId: d.id }] }, adminB),
      ]);
      expect([r1.status, r2.status], JSON.stringify([r1.body, r2.body])).toEqual([200, 200]);
      const col = await columns(v.id);
      expect(((col.gallery as string[]) ?? []).length).toBeLessThanOrEqual(4);
      await assertConsistent(v.id, [a.id, b.id, c.id, d.id]);
      await put(v, { gallery: [{ mediaId: a.id }, { mediaId: b.id }] });
    }
  }, 60_000);
});

describe("TC-745: cùng cụm, cùng ảnh, một bìa một bộ ảnh", () => {
  it("không 500, cột không trùng, bộ ảnh không chứa bìa", async () => {
    const v = await createVenue();
    for (let i = 0; i < 10; i++) {
      const m = await pending();
      const [r1, r2] = await Promise.all([
        put(v, { coverImage: { mediaId: m.id }, gallery: [] }),
        put(v, { coverImage: null, gallery: [{ mediaId: m.id }] }),
      ]);
      expect(r1.status, JSON.stringify(r1.body)).toBe(200);
      expect(r2.status, JSON.stringify(r2.body)).toBe(200);
      const col = await columns(v.id);
      const all = [col.coverImage, ...((col.gallery as string[] | null) ?? [])].filter(Boolean);
      expect(new Set(all).size).toBe(all.length);
      await assertConsistent(v.id, [m.id]);
      await put(v, { coverImage: null, gallery: [] });
    }
  }, 60_000);
});

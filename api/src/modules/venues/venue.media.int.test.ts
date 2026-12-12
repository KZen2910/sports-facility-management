import { readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { MediaPurpose, MediaStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { VENUE_IMAGE_MESSAGES as MSG } from "../../lib/venueImages";
import { ensureTestDatabase } from "../../../test/db";
import { createAsset, createStoredAsset, fake } from "../../../test/mediaFixtures";
import {
  cleanupVenueData,
  createBookingRow,
  createCourt,
  createSport,
  createUserWithCookie,
  createVenue,
  uid,
  vnTime,
} from "../../../test/venueFixtures";

// media-upload: lưu cụm sân với ảnh tải lên (TC-722..741). Cần MySQL test; storage là bản giả.

type Session = Awaited<ReturnType<typeof createUserWithCookie>>;
let adminA: Session;
let adminB: Session;
let customer: Session;
let staff: Session;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  adminA = await createUserWithCookie(Role.ADMIN);
  adminB = await createUserWithCookie(Role.ADMIN);
  customer = await createUserWithCookie(Role.CUSTOMER);
  staff = await createUserWithCookie(Role.STAFF);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const putBody = (v: { name: string; slug: string }, extra: Record<string, unknown> = {}) => ({
  name: v.name,
  slug: v.slug,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...extra,
});
const put = (v: { id: number; name: string; slug: string }, extra: object, who = adminA) =>
  request(app)
    .put(`/api/admin/venues/${v.id}`)
    .set("Cookie", who.cookie)
    .send(putBody(v, extra as Record<string, unknown>));
const pending = (who = adminA) => createAsset({ uploadedById: who.user.id });
const asset = (id: number) => prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
const columns = (id: number) =>
  prisma.venue.findUniqueOrThrow({ where: { id }, select: { coverImage: true, gallery: true } });
const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as { field: string; message: string }[];

describe("TC-722, TC-723: dữ liệu cũ (chỉ ảnh mẫu) giữ nguyên trạng", () => {
  it("TC-722: ảnh mẫu vẫn là chuỗi key ở mọi endpoint đọc", async () => {
    const v = await createVenue();
    await prisma.venue.update({
      where: { id: v.id },
      data: { coverImage: "football-1", gallery: ["football-2", "pickleball-1"] },
    });
    const detail = await request(app).get(`/api/admin/venues/${v.id}`).set("Cookie", adminA.cookie);
    expect(detail.body.data.coverImage).toBe("football-1");
    expect(detail.body.data.gallery).toEqual(["football-2", "pickleball-1"]);
    const list = await request(app)
      .get(`/api/admin/venues?q=${v.slug}`)
      .set("Cookie", adminA.cookie);
    expect(list.body.data[0]).toMatchObject({
      coverImage: "football-1",
      gallery: ["football-2", "pickleball-1"],
    });
    expect(Object.keys(list.body.data[0])).not.toContain("images");
    expect(await columns(v.id)).toEqual({
      coverImage: "football-1",
      gallery: ["football-2", "pickleball-1"],
    });
  });

  it("TC-723: PUT toàn ảnh mẫu như API cũ; PUT không gửi trường ảnh giữ nguyên, không chạm media_assets", async () => {
    const v = await createVenue();
    const before = await prisma.mediaAsset.count();
    const res = await put(v, { coverImage: "football-1", gallery: ["football-2"] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ coverImage: "football-1", gallery: ["football-2"] });
    const keep = await put(v, { name: `${v.name} đổi` });
    expect(keep.status).toBe(200);
    expect(keep.body.data).toMatchObject({ coverImage: "football-1", gallery: ["football-2"] });
    expect(await prisma.mediaAsset.count()).toBe(before);
  });
});

describe("TC-726, TC-727, TC-734: gắn ảnh, thứ tự, mép giới hạn", () => {
  it("TC-726: gắn bìa + bộ ảnh trộn; thứ tự giữ nguyên; ATTACHED, owner, response dạng object", async () => {
    const v = await createVenue();
    const m1 = await pending();
    const m2 = await pending();
    const res = await put(v, {
      coverImage: { mediaId: m1.id, alt: "Sân 1" },
      gallery: ["football-2", { mediaId: m2.id }, "pickleball-1"],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await columns(v.id)).toEqual({
      coverImage: `m:${m1.id}`,
      gallery: ["football-2", `m:${m2.id}`, "pickleball-1"],
    });
    for (const id of [m1.id, m2.id]) {
      const row = await asset(id);
      expect(row.status).toBe(MediaStatus.ATTACHED);
      expect(row.ownerId).toBe(v.id);
      expect(row.attachedAt).not.toBeNull();
    }
    expect((await asset(m1.id)).alt).toBe("Sân 1");
    expect(res.body.data.coverImage).toEqual({
      mediaId: m1.id,
      url: expect.stringMatching(/^https:\/\/res\.cloudinary\.com\/.+c_fill,g_center,ar_16:10/),
      width: 1600,
      height: 1000,
      alt: "Sân 1",
    });
    expect(res.body.data.gallery[0]).toBe("football-2");
    expect(res.body.data.gallery[1]).toMatchObject({ mediaId: m2.id, alt: null });
    expect(res.body.data.gallery[2]).toBe("pickleball-1");
  });

  it("TC-727: đổi thứ tự không đổi trạng thái media_assets; GET công khai theo thứ tự đã lưu", async () => {
    const v = await createVenue();
    const [a, b] = [await pending(), await pending()];
    await put(v, { gallery: [{ mediaId: a.id }, "football-2", { mediaId: b.id }] });
    const stamp = (await asset(a.id)).attachedAt;
    const res = await put(v, { gallery: [{ mediaId: b.id }, { mediaId: a.id }, "football-2"] });
    expect(res.status).toBe(200);
    expect((await columns(v.id)).gallery).toEqual([`m:${b.id}`, `m:${a.id}`, "football-2"]);
    expect((await asset(a.id)).status).toBe(MediaStatus.ATTACHED);
    expect((await asset(a.id)).attachedAt).toEqual(stamp);
    const pub = await request(app).get(`/api/venues/${v.slug}`);
    expect(pub.status).toBe(200);
    expect(
      pub.body.data.gallery.map((g: unknown) =>
        typeof g === "string" ? g : (g as { mediaId: number }).mediaId,
      ),
    ).toEqual([b.id, a.id, "football-2"]);
  });

  it("TC-734: 1 bìa + 4 ảnh, bìa trống + 4 ảnh, gallery rỗng", async () => {
    const v = await createVenue();
    const five = [
      await pending(),
      await pending(),
      await pending(),
      await pending(),
      await pending(),
    ];
    const full = await put(v, {
      coverImage: { mediaId: five[0]!.id },
      gallery: five.slice(1).map((m) => ({ mediaId: m.id })),
    });
    expect(full.status).toBe(200);
    const noCover = await put(v, {
      coverImage: null,
      gallery: five.slice(1).map((m) => ({ mediaId: m.id })),
    });
    expect(noCover.status).toBe(200);
    expect(noCover.body.data.coverImage).toBeNull();
    expect(noCover.body.data.gallery).toHaveLength(4);
    expect((await asset(five[0]!.id)).status).toBe(MediaStatus.DETACHED);
    const empty = await put(v, { gallery: [] });
    expect(empty.status).toBe(200);
    expect(empty.body.data.gallery).toEqual([]);
  });
});

describe("TC-728..733: ảnh không hợp lệ → 400, DB không đổi", () => {
  const expectUnchanged = async (
    v: { id: number },
    cover: string | null,
    gallery: string[] | null,
  ) => {
    expect(await columns(v.id)).toEqual({ coverImage: cover, gallery });
  };

  it("TC-728: UPLOADING, DELETING, purpose khác → 400 mediaInvalid", async () => {
    const v = await createVenue();
    for (const row of [
      await createAsset({ uploadedById: adminA.user.id, status: MediaStatus.UPLOADING }),
      await createAsset({ uploadedById: adminA.user.id, status: MediaStatus.DELETING }),
      await createAsset({ uploadedById: adminA.user.id, purpose: MediaPurpose.USER_AVATAR }),
    ]) {
      const res = await put(v, { coverImage: { mediaId: row.id } });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(detailsOf(res)).toEqual([{ field: "coverImage", message: MSG.mediaInvalid }]);
      const g = await put(v, { gallery: [{ mediaId: row.id }] });
      expect(detailsOf(g)).toEqual([{ field: "gallery", message: MSG.mediaInvalid }]);
      expect((await asset(row.id)).ownerId).toBeNull();
    }
    await expectUnchanged(v, null, null);
  });

  it("TC-728: id không tồn tại → 400", async () => {
    const v = await createVenue();
    const res = await put(v, { coverImage: { mediaId: 999_999_999 } });
    expect(res.status).toBe(400);
    expect(detailsOf(res)[0]?.message).toBe(MSG.mediaInvalid);
  });

  it("TC-729: ảnh PENDING của quản lý khác → 400, vẫn gắn được bởi chủ ảnh", async () => {
    const v = await createVenue();
    const m1 = await pending(adminA);
    const res = await put(v, { coverImage: { mediaId: m1.id } }, adminB);
    expect(res.status).toBe(400);
    expect(detailsOf(res)[0]?.message).toBe(MSG.mediaInvalid);
    const row = await asset(m1.id);
    expect([row.status, row.ownerId]).toEqual([MediaStatus.PENDING, null]);
    expect((await put(v, { coverImage: { mediaId: m1.id } }, adminA)).status).toBe(200);
  });

  it("TC-730: ảnh ATTACHED / DETACHED của cụm khác → 400, owner không đổi", async () => {
    const x = await createVenue();
    const y = await createVenue();
    const m1 = await pending();
    expect((await put(x, { gallery: [{ mediaId: m1.id }] })).status).toBe(200);
    const attached = await put(y, { gallery: [{ mediaId: m1.id }] });
    expect(attached.status).toBe(400);
    await put(x, { gallery: [] }); // m1 → DETACHED
    expect((await asset(m1.id)).status).toBe(MediaStatus.DETACHED);
    const detached = await put(y, { gallery: [{ mediaId: m1.id }] });
    expect(detached.status).toBe(400);
    expect((await asset(m1.id)).ownerId).toBe(x.id);
    await expectUnchanged(y, null, null);
  });

  it("TC-733: > 4, trùng, bìa trong gallery, key lạ → 400; ảnh hợp lệ khác không bị gắn", async () => {
    const v = await createVenue();
    const m = await pending();
    const cases: Array<[Record<string, unknown>, string]> = [
      [
        { gallery: [{ mediaId: m.id }, "football-1", "football-2", "football-3", "football-4"] },
        MSG.tooMany,
      ],
      [{ gallery: [{ mediaId: m.id }, { mediaId: m.id }] }, MSG.galleryDuplicate],
      [{ gallery: ["football-1", "football-1"] }, MSG.galleryDuplicate],
      [{ coverImage: { mediaId: m.id }, gallery: [{ mediaId: m.id }] }, MSG.galleryHasCover],
      [{ gallery: [{ mediaId: m.id }, "football-99"] }, MSG.galleryItemInvalid],
    ];
    for (const [extra, message] of cases) {
      const res = await put(v, extra);
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.message)).toContain(message);
      expect((await asset(m.id)).status).toBe(MediaStatus.PENDING);
    }
    await expectUnchanged(v, null, null);
  });

  it("TC-733: chỉ gửi gallery chứa ảnh bìa đang lưu (kiểm sau khi gộp) → 400", async () => {
    const v = await createVenue();
    const m = await pending();
    await put(v, { coverImage: { mediaId: m.id } });
    const res = await put(v, { gallery: [{ mediaId: m.id }] });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "gallery", message: MSG.galleryHasCover }]);
    expect((await asset(m.id)).status).toBe(MediaStatus.ATTACHED);
  });
});

describe("TC-735, TC-736: gỡ ảnh và hoàn tác trong 24 giờ", () => {
  it("TC-735: gỡ bìa + ảnh bộ ảnh → DETACHED, cột NULL (không đôn ảnh khác), file chưa xoá", async () => {
    const v = await createVenue();
    const m1 = await createStoredAsset({ uploadedById: adminA.user.id });
    const m2 = await createStoredAsset({ uploadedById: adminA.user.id });
    await put(v, { coverImage: { mediaId: m1.id }, gallery: [{ mediaId: m2.id }, "football-2"] });
    const res = await put(v, { coverImage: null, gallery: ["football-2"] });
    expect(res.status).toBe(200);
    expect(await columns(v.id)).toEqual({ coverImage: null, gallery: ["football-2"] });
    for (const m of [m1, m2]) {
      const row = await asset(m.id);
      expect(row.status).toBe(MediaStatus.DETACHED);
      expect(row.ownerId).toBe(v.id);
      expect(row.detachedAt).not.toBeNull();
      expect(Math.abs((row.detachedAt?.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
      expect(fake.has(row.storageKey)).toBe(true);
    }
  });

  it("TC-736: gắn lại ảnh DETACHED vào đúng cụm cũ → ATTACHED, detached_at NULL, attached_at còn", async () => {
    const v = await createVenue();
    const m1 = await pending();
    await put(v, { coverImage: { mediaId: m1.id } });
    const firstAttach = (await asset(m1.id)).attachedAt;
    await put(v, { coverImage: null });
    const res = await put(v, { coverImage: { mediaId: m1.id } });
    expect(res.status).toBe(200);
    const row = await asset(m1.id);
    expect(row.status).toBe(MediaStatus.ATTACHED);
    expect(row.detachedAt).toBeNull();
    expect(row.attachedAt).toEqual(firstAttach);
    const pub = await request(app).get(`/api/venues/${v.slug}`);
    expect(pub.body.data.coverImage).toMatchObject({ mediaId: m1.id });
  });

  it("chỉ gửi bìa: ảnh bộ ảnh đang gắn được giữ nguyên (không bị gỡ)", async () => {
    const v = await createVenue();
    const g = await pending();
    await put(v, { gallery: [{ mediaId: g.id }] });
    const res = await put(v, { coverImage: "football-1" });
    expect(res.status).toBe(200);
    expect((await asset(g.id)).status).toBe(MediaStatus.ATTACHED);
    expect((await columns(v.id)).gallery).toEqual([`m:${g.id}`]);
  });
});

describe("dữ liệu rác đang lưu không làm hỏng lần lưu khác", () => {
  it("PUT chỉ gửi bìa khi bộ ảnh có m:<id> không còn dùng được → 200, cột bộ ảnh được ghi lại sạch", async () => {
    const v = await createVenue();
    await prisma.venue.update({
      where: { id: v.id },
      data: { gallery: ["m:999999", "football-2"] },
    });
    const res = await put(v, { coverImage: "football-1" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await columns(v.id)).toEqual({ coverImage: "football-1", gallery: ["football-2"] });
  });
});

describe("TC-737: alt", () => {
  it("lưu theo NFC, null / rỗng → null, không gửi alt giữ alt cũ, giữ nguyên văn bản có thẻ", async () => {
    const v = await createVenue();
    const m = await pending();
    const altOf = async () => (await asset(m.id)).alt;
    await put(v, { coverImage: { mediaId: m.id, alt: "a".repeat(150) } });
    expect((await altOf())?.length).toBe(150);
    const tooLong = await put(v, { coverImage: { mediaId: m.id, alt: "a".repeat(151) } });
    expect(tooLong.status).toBe(400);
    expect(detailsOf(tooLong).map((d) => d.message)).toContain("Mô tả ảnh tối đa 150 ký tự");
    await put(v, { coverImage: { mediaId: m.id, alt: "é" } });
    expect(await altOf()).toBe("é");
    await put(v, { coverImage: { mediaId: m.id } });
    expect(await altOf()).toBe("é");
    await put(v, { coverImage: { mediaId: m.id, alt: "<script>x</script>" } });
    expect(await altOf()).toBe("<script>x</script>");
    for (const empty of [null, ""]) {
      await put(v, { coverImage: { mediaId: m.id, alt: "co" } });
      const res = await put(v, { coverImage: { mediaId: m.id, alt: empty } });
      expect(res.body.data.coverImage.alt).toBeNull();
    }
  });
});

describe("TC-738, TC-739: POST trong transaction, rollback", () => {
  const body = (extra: Record<string, unknown>) => ({
    name: `QA Ảnh ${uid()}`,
    slug: `qa-img-${uid()}`,
    address: "12 Lê Lợi, Q1",
    openTime: "06:00",
    closeTime: "23:00",
    ...extra,
  });
  const create = (extra: Record<string, unknown>, who = adminA) =>
    request(app).post("/api/admin/venues").set("Cookie", who.cookie).send(body(extra));

  it("TC-738: ảnh của người khác → 400, không tạo cụm; ảnh đúng → 201, owner = cụm mới", async () => {
    const m1 = await pending(adminA);
    const m2 = await pending(adminB);
    const venuesBefore = await prisma.venue.count();
    const bad = await create({ coverImage: { mediaId: m1.id }, gallery: [{ mediaId: m2.id }] });
    expect(bad.status).toBe(400);
    expect(await prisma.venue.count()).toBe(venuesBefore);
    expect((await asset(m1.id)).status).toBe(MediaStatus.PENDING);
    const good = await create({ coverImage: { mediaId: m1.id } });
    expect(good.status, JSON.stringify(good.body)).toBe(201);
    const row = await asset(m1.id);
    expect([row.status, row.ownerId]).toEqual([MediaStatus.ATTACHED, good.body.data.id]);
    expect(good.body.data.coverImage).toMatchObject({ mediaId: m1.id });
  });

  it("TC-739: slug trùng → 409 như cũ, ảnh vẫn PENDING; HOURS_CONFLICT kèm ảnh → rollback", async () => {
    const existing = await createVenue();
    const m1 = await pending();
    const dup = await create({ slug: existing.slug, coverImage: { mediaId: m1.id } });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("SLUG_TAKEN");
    expect((await asset(m1.id)).status).toBe(MediaStatus.PENDING);

    // PUT đổi giờ gây xung đột + đổi ảnh: cả transaction rollback
    const v = await createVenue({ openTime: "06:00", closeTime: "23:00" });
    const sport = await createSport();
    const court = await createCourt(v.id, sport.id);
    await createBookingRow({
      userId: customer.user.id,
      courtId: court.id,
      startAt: vnTime(3, 20),
      endAt: vnTime(3, 21),
    });
    const m2 = await pending();
    const res = await put(v, { coverImage: { mediaId: m2.id }, closeTime: "19:00" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("HOURS_CONFLICT_BOOKINGS");
    expect((await asset(m2.id)).status).toBe(MediaStatus.PENDING);
    expect((await columns(v.id)).coverImage).toBeNull();
  });
});

describe("TC-740, TC-741: quyền", () => {
  it("TC-740: khách / nhân viên 403, chưa đăng nhập 401; cụm và media_assets không đổi", async () => {
    const v = await createVenue();
    const m = await pending();
    for (const who of [customer, staff]) {
      expect((await put(v, { coverImage: { mediaId: m.id } }, who)).status).toBe(403);
    }
    const anon = await request(app)
      .put(`/api/admin/venues/${v.id}`)
      .send(putBody(v, { coverImage: { mediaId: m.id } }));
    expect(anon.status).toBe(401);
    expect((await asset(m.id)).status).toBe(MediaStatus.PENDING);
    expect((await columns(v.id)).coverImage).toBeNull();
  });

  it("TC-741 (BA-5): PUT / POST cụm giữ chính sách demo hiện có, không có ngoại lệ riêng cho ảnh", async () => {
    // Route cụm sân hiện KHÔNG chặn tài khoản demo (venues giữ nguyên); ảnh không đổi điều đó.
    const src = readFileSync(path.resolve(__dirname, "venue.routes.ts"), "utf8");
    expect(src).not.toMatch(/demo/i);
  });
});

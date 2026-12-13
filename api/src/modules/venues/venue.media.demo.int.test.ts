import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { MediaStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createAsset } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie, createVenue } from "../../../test/venueFixtures";

// media-upload TC-831 (M-1): tài khoản demo đổi ảnh mẫu thoải mái nhưng không đụng được ảnh tải lên.
// Danh sách demo chỉ có một email ngẫu nhiên của lần chạy (vi.mock env), cùng cách demoAccount.int.test.ts.
const { DEMO_EMAIL } = vi.hoisted(() => ({
  DEMO_EMAIL: `test-demo-media-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_EMAIL] } };
});

type Session = Awaited<ReturnType<typeof createUserWithCookie>>;
let demo: Session;
let admin: Session;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const d = await createUserWithCookie(Role.ADMIN);
  await prisma.user.update({ where: { id: d.user.id }, data: { email: DEMO_EMAIL } });
  demo = d;
  admin = await createUserWithCookie(Role.ADMIN);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const body = (v: { name: string; slug: string }, extra: Record<string, unknown>) => ({
  name: v.name,
  slug: v.slug,
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
  ...extra,
});
const put = (v: { id: number; name: string; slug: string }, extra: object, who: Session) =>
  request(app)
    .put(`/api/admin/venues/${v.id}`)
    .set("Cookie", who.cookie)
    .send(body(v, extra as Record<string, unknown>));
const snapshot = async (venueId: number, ids: number[]) => ({
  venue: await prisma.venue.findUniqueOrThrow({
    where: { id: venueId },
    select: { coverImage: true, gallery: true },
  }),
  assets: await prisma.mediaAsset.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    select: { id: true, status: true, ownerId: true, alt: true },
  }),
});

// Cụm: bìa m1 (alt "Bìa"), bộ ảnh [football-2, m2, m3, pickleball-1]
const setup = async () => {
  const v = await createVenue();
  const mk = (alt: string | null) =>
    createAsset({
      uploadedById: admin.user.id,
      status: MediaStatus.ATTACHED,
      ownerId: v.id,
      attachedAt: new Date(),
      alt,
    });
  const [m1, m2, m3] = [await mk("Bìa"), await mk(null), await mk(null)] as [
    { id: number },
    { id: number },
    { id: number },
  ];
  await prisma.venue.update({
    where: { id: v.id },
    data: {
      coverImage: `m:${m1.id}`,
      gallery: ["football-2", `m:${m2.id}`, `m:${m3.id}`, "pickleball-1"],
    },
  });
  return { v, m1, m2, m3, ids: [m1.id, m2.id, m3.id] };
};

describe("TC-831: tài khoản demo và ảnh tải lên (M-1)", () => {
  it("demo đổi / thêm / bớt ảnh mẫu, giữ nguyên ảnh tải lên (id, thứ tự, alt, vai trò) → 200", async () => {
    const { v, m1, m2, m3 } = await setup();
    const res = await put(
      v,
      {
        coverImage: { mediaId: m1.id },
        gallery: ["football-5", { mediaId: m2.id }, { mediaId: m3.id }],
      },
      demo,
    );
    expect(res.status).toBe(200);
    expect((await snapshot(v.id, [])).venue.gallery).toEqual([
      "football-5",
      `m:${m2.id}`,
      `m:${m3.id}`,
    ]);
  });

  it("demo gửi lại đúng alt đang lưu → 200 (không tính là sửa alt)", async () => {
    const { v, m1, m2, m3 } = await setup();
    const res = await put(
      v,
      {
        coverImage: { mediaId: m1.id, alt: "Bìa" },
        gallery: [{ mediaId: m2.id }, { mediaId: m3.id }],
      },
      demo,
    );
    expect(res.status).toBe(200);
  });

  it("demo cụm chỉ có ảnh mẫu: đổi ảnh mẫu → 200", async () => {
    const v = await createVenue();
    const res = await put(v, { coverImage: "football-1", gallery: ["football-2"] }, demo);
    expect(res.status).toBe(200);
    expect((await put(v, { coverImage: null, gallery: [] }, demo)).status).toBe(200);
  });

  const forbidden: [string, (s: Awaited<ReturnType<typeof setup>>) => object][] = [
    ["gỡ ảnh bộ ảnh tải lên", (s) => ({ gallery: ["football-2", { mediaId: s.m3.id }] })],
    ["gỡ ảnh bìa tải lên", () => ({ coverImage: "football-1" })],
    ["bỏ ảnh bìa (null)", () => ({ coverImage: null })],
    ["bỏ hết bộ ảnh", () => ({ gallery: [] })],
    [
      "đổi thứ tự hai ảnh tải lên",
      (s) => ({
        gallery: ["football-2", { mediaId: s.m3.id }, { mediaId: s.m2.id }, "pickleball-1"],
      }),
    ],
    [
      "đổi vai trò: bìa ↔ bộ ảnh",
      (s) => ({
        coverImage: { mediaId: s.m2.id },
        gallery: [{ mediaId: s.m1.id }, { mediaId: s.m3.id }],
      }),
    ],
    ["sửa alt", (s) => ({ coverImage: { mediaId: s.m1.id, alt: "Đổi alt" } })],
    ["xoá alt", (s) => ({ coverImage: { mediaId: s.m1.id, alt: null } })],
  ];
  it.each(forbidden)("demo %s → 403 DEMO_ACCOUNT_READONLY, DB không đổi", async (_n, make) => {
    const s = await setup();
    const before = await snapshot(s.v.id, s.ids);
    const res = await put(s.v, make(s), demo);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect(await snapshot(s.v.id, s.ids)).toEqual(before);
  });

  it("demo thêm ảnh tải lên (PUT) → 403, ảnh vẫn PENDING; POST cụm kèm ảnh → 403, không tạo cụm", async () => {
    const v = await createVenue();
    const m = await createAsset({ uploadedById: demo.user.id });
    const res = await put(v, { gallery: [{ mediaId: m.id }] }, demo);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
      MediaStatus.PENDING,
    );

    const slug = `demo-${Math.random().toString(36).slice(2, 10)}`;
    const post = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", demo.cookie)
      .send(body({ name: `Demo ${slug}`, slug }, { coverImage: { mediaId: m.id } }));
    expect(post.status).toBe(403);
    expect(await prisma.venue.count({ where: { slug } })).toBe(0);
  });

  it("demo gửi mediaId không hợp lệ (không tồn tại / của người khác) → vẫn 403, không phân biệt với 400", async () => {
    const v = await createVenue();
    const other = await createAsset({ uploadedById: demo.user.id });
    for (const id of [other.id, 2147483000]) {
      const res = await put(v, { gallery: [{ mediaId: id }] }, demo);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    }
    // admin thật gửi cùng ảnh của người khác → 400 như cũ
    expect((await put(v, { gallery: [{ mediaId: other.id }] }, admin)).status).toBe(400);
  });

  it("admin thật vẫn gỡ, đổi thứ tự, sửa alt, thêm ảnh tải lên", async () => {
    const s = await setup();
    const extra = await createAsset({ uploadedById: admin.user.id });
    const res = await put(
      s.v,
      {
        coverImage: { mediaId: s.m1.id, alt: "Đổi alt" },
        gallery: [{ mediaId: s.m3.id }, { mediaId: s.m2.id }, { mediaId: extra.id }],
      },
      admin,
    );
    expect(res.status).toBe(200);
    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: s.m1.id } });
    expect(row.alt).toBe("Đổi alt");
    expect((await prisma.venue.findUniqueOrThrow({ where: { id: s.v.id } })).gallery).toEqual([
      `m:${s.m3.id}`,
      `m:${s.m2.id}`,
      `m:${extra.id}`,
    ]);
    const removed = await put(s.v, { coverImage: null, gallery: [] }, admin);
    expect(removed.status).toBe(200);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: s.m1.id } })).status).toBe(
      MediaStatus.DETACHED,
    );
  });
});

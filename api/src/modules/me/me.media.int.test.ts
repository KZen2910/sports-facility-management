import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { MediaPurpose, MediaStatus, Role } from "../../generated/prisma/enums";
import { createDemoCheck, createDemoReadonlyGuard } from "../../lib/demoGuard";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
} from "../../../test/bookingFixtures";
import { TEST_PASSWORD, createUser, ensureTestDatabase } from "../../../test/db";
import { sessionWithCookie } from "../../../test/sessionFixtures";
import {
  createAsset,
  fake,
  jpegImage,
  padTo,
  pdfFile,
  photoReq,
  createAdmin,
} from "../../../test/mediaFixtures";
import { cleanupVenueData, cookieFor, createUserWithCookie } from "../../../test/venueFixtures";
import { MEDIA_MESSAGES } from "../media/media.messages";
import { createMediaLock } from "../media/media.lock";
import { runMediaMaintenance } from "../media/media.maintenance";
import { createProfileMediaLimiter } from "./me.media.rateLimit";
import { type ProfileMediaRouterOptions, createProfileMediaRouter } from "./me.media.routes";

// account-tabs: /api/me/media/* (TC-871..899, 902). Cần MySQL test; kho ảnh là bản giả.

type Kind = "avatar" | "cover";

const miniApp = (options: ProfileMediaRouterOptions = {}) => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api/me/media", createProfileMediaRouter(options));
  a.use(notFoundHandler);
  a.use(errorHandler);
  return a;
};

const upload = (
  cookie: string | undefined,
  kind: Kind,
  file: Buffer,
  target: express.Express = app,
  fields: Record<string, string> = {},
) => {
  const req = request(target).post(`/api/me/media/${kind}`);
  if (cookie) req.set("Cookie", cookie);
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  return req.attach("file", file, { filename: "a.jpg", contentType: "image/jpeg" });
};

const remove = (cookie: string | undefined, kind: Kind) => {
  const req = request(app).delete(`/api/me/media/${kind}`);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

const assetsOf = (userId: number) =>
  prisma.mediaAsset.findMany({ where: { uploadedById: userId }, orderBy: { id: "asc" } });

let staff: Awaited<ReturnType<typeof createUserWithCookie>>;
let customer: Awaited<ReturnType<typeof createUserWithCookie>>;
let admin: Awaited<ReturnType<typeof createUserWithCookie>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  staff = await createUserWithCookie(Role.STAFF);
  customer = await createUserWithCookie(Role.CUSTOMER);
  admin = await createAdmin();
});
beforeEach(async () => {
  fake.reset();
  await prisma.user.updateMany({
    where: { id: { in: [staff.user.id, customer.user.id, admin.user.id] } },
    data: { avatarMediaId: null, coverMediaId: null },
  });
  await prisma.mediaAsset.deleteMany({
    where: { uploadedById: { in: [staff.user.id, customer.user.id, admin.user.id] } },
  });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST avatar", () => {
  it("TC-871: 200 PublicUser, ảnh ATTACHED, cột trỏ đúng, transform 1:1", async () => {
    const res = await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.avatarUrl).toContain("ar_1:1");
    expect(res.body.data.coverUrl).toBeNull();
    const [asset] = await assetsOf(customer.user.id);
    expect(asset).toMatchObject({
      purpose: MediaPurpose.USER_AVATAR,
      status: MediaStatus.ATTACHED,
      ownerId: customer.user.id,
    });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(row.avatarMediaId).toBe(asset?.id);
    expect(fake.has(asset?.storageKey ?? "")).toBe(true);
  });

  it("TC-872: file hỏng / PDF / quá lớn → 415 / 413; ảnh cũ giữ nguyên", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const before = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect((await upload(customer.cookie, "avatar", pdfFile())).status).toBe(415);
    const big = padTo(await jpegImage(600, 600), 5_242_880 + 10);
    expect((await upload(customer.cookie, "avatar", big)).status).toBe(413);
    expect((await upload(customer.cookie, "avatar", await jpegImage(6001, 300))).status).toBe(422);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(after.avatarMediaId).toBe(before.avatarMediaId);
  });

  it("TC-873: 255×300 → 422 theo loại; 256×256 → 200", async () => {
    const small = await upload(customer.cookie, "avatar", await jpegImage(255, 300));
    expect(small.status).toBe(422);
    expect(small.body.error).toMatchObject({
      code: "MEDIA_DIMENSIONS_TOO_SMALL",
      message: "Ảnh quá nhỏ (tối thiểu 256×256 px)",
    });
    expect((await upload(customer.cookie, "avatar", await jpegImage(256, 256))).status).toBe(200);
  });

  it("TC-877: tải ảnh B thì ảnh A DETACHED, chỉ 1 ảnh ATTACHED", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    await upload(customer.cookie, "avatar", await jpegImage(500, 500));
    const rows = await assetsOf(customer.user.id);
    expect(rows.map((r) => r.status)).toEqual([MediaStatus.DETACHED, MediaStatus.ATTACHED]);
    expect(rows[0]?.detachedAt).not.toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(row.avatarMediaId).toBe(rows[1]?.id);
  });

  it("TC-878: 2 POST song song (lock nới) → đúng 1 ảnh ATTACHED", async () => {
    const lock = createMediaLock(5);
    // perUser 1 vẫn áp: dùng 2 lock riêng để ép chạy song song thật sự
    const other = createMediaLock(5);
    const a1 = miniApp({ lock });
    const a2 = miniApp({ lock: other });
    const jpeg = await jpegImage(600, 600);
    const [r1, r2] = await Promise.all([
      upload(customer.cookie, "avatar", jpeg, a1),
      upload(customer.cookie, "avatar", jpeg, a2),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const rows = await assetsOf(customer.user.id);
    expect(rows.filter((r) => r.status === MediaStatus.ATTACHED)).toHaveLength(1);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(rows.find((r) => r.status === MediaStatus.ATTACHED)?.id).toBe(row.avatarMediaId);
  });

  it("TC-880: field chữ mediaId / url → 400 MEDIA_FILE_REQUIRED", async () => {
    const res = await upload(customer.cookie, "avatar", await jpegImage(600, 600), app, {
      mediaId: "1",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: "MEDIA_FILE_REQUIRED",
      message: "Vui lòng chọn một ảnh",
    });
    expect(await assetsOf(customer.user.id)).toHaveLength(0);
  });

  it("TC-881: ảnh của A không bị B đụng tới", async () => {
    const b = await createUserWithCookie(Role.CUSTOMER);
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const before = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    await upload(b.cookie, "avatar", await jpegImage(600, 600));
    await remove(b.cookie, "avatar");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(after.avatarMediaId).toBe(before.avatarMediaId);
  });

  it("TC-888: kho ảnh lỗi → 502, ảnh cũ giữ ATTACHED", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const before = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    fake.failNext("upload");
    const res = await upload(customer.cookie, "avatar", await jpegImage(500, 500));
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("MEDIA_STORAGE_FAILED");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(after.avatarMediaId).toBe(before.avatarMediaId);
    expect((await assetsOf(customer.user.id)).map((r) => r.status)).toEqual([MediaStatus.ATTACHED]);
  });

  it("TC-893: không phải multipart → 400 MEDIA_FILE_REQUIRED", async () => {
    const res = await request(app)
      .post("/api/me/media/avatar")
      .set("Cookie", customer.cookie)
      .send({ a: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("MEDIA_FILE_REQUIRED");
  });

  it("TC-894: chưa đăng nhập → 401 và không có dòng media", async () => {
    const count = () => prisma.mediaAsset.count({ where: { purpose: MediaPurpose.USER_AVATAR } });
    const before = await count();
    for (const kind of ["avatar", "cover"] as const) {
      expect((await upload(undefined, kind, await jpegImage(600, 600))).status).toBe(401);
      expect((await remove(undefined, kind)).status).toBe(401);
    }
    expect(await count()).toBe(before);
  });
});

describe("DELETE avatar", () => {
  it("TC-879: gỡ ảnh → DETACHED, cột NULL; gỡ lần hai vẫn 200", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const first = await remove(customer.cookie, "avatar");
    expect(first.status).toBe(200);
    expect(first.body.data.avatarUrl).toBeNull();
    const [asset] = await assetsOf(customer.user.id);
    expect(asset?.status).toBe(MediaStatus.DETACHED);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(row.avatarMediaId).toBeNull();
    expect((await remove(customer.cookie, "avatar")).status).toBe(200);
  });
});

describe("ảnh bìa", () => {
  it("TC-882: khách POST / DELETE cover → 403 FORBIDDEN, không đọc body", async () => {
    const res = await upload(customer.cookie, "cover", await jpegImage(1400, 500));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    expect((await remove(customer.cookie, "cover")).status).toBe(403);
    expect(fake.uploadCalls).toBe(0);
    expect(await assetsOf(customer.user.id)).toHaveLength(0);
  });

  it("TC-874 / TC-883: STAFF và ADMIN tải được; 1199×400 → 422; xoá hai lần 200", async () => {
    for (const u of [staff, admin]) {
      const small = await upload(u.cookie, "cover", await jpegImage(1199, 400));
      expect(small.status).toBe(422);
      expect(small.body.error.message).toBe("Ảnh quá nhỏ (tối thiểu 1200×400 px)");
      const ok = await upload(u.cookie, "cover", await jpegImage(1400, 500));
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.data.coverUrl).toContain("ar_3:1");
      expect((await remove(u.cookie, "cover")).body.data.coverUrl).toBeNull();
      expect((await remove(u.cookie, "cover")).status).toBe(200);
    }
  });

  it("TC-884: khách có cover_media_id trong DB vẫn nhận coverUrl null", async () => {
    const asset = await createAsset({
      uploadedById: customer.user.id,
      purpose: MediaPurpose.PROFILE_COVER,
      status: MediaStatus.ATTACHED,
      ownerId: customer.user.id,
    });
    await prisma.user.update({ where: { id: customer.user.id }, data: { coverMediaId: asset.id } });
    const res = await request(app).get("/api/auth/me").set("Cookie", customer.cookie);
    expect(res.body.data.coverUrl).toBeNull();
  });
});

describe("tài khoản demo, chưa bật, giới hạn", () => {
  it("TC-886: demo bị 403 trước khi đọc body, không tốn lượt, không gọi kho", async () => {
    const demo = await createUser({ role: Role.ADMIN });
    const cookie = await cookieFor(demo);
    const a = miniApp({
      isDemo: createDemoCheck([demo.email]),
      demoGuard: createDemoReadonlyGuard([demo.email], MEDIA_MESSAGES.demoReadonly),
    });
    for (const kind of ["avatar", "cover"] as const) {
      expect((await upload(cookie, kind, await jpegImage(1400, 500), a)).status).toBe(403);
    }
    const del = await request(a).delete("/api/me/media/avatar").set("Cookie", cookie);
    expect(del.status).toBe(403);
    expect(del.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect(fake.uploadCalls).toBe(0);
  });

  it("TC-887 / TC-895: chưa bật → status DISABLED, POST 503; status theo vai trò", async () => {
    const off = miniApp({ storage: null });
    const status = await request(off).get("/api/me/media/status").set("Cookie", customer.cookie);
    expect(status.body.data).toMatchObject({ uploadEnabled: false, reason: "DISABLED" });
    const post = await upload(customer.cookie, "avatar", await jpegImage(600, 600), off);
    expect(post.status).toBe(503);
    expect(post.body.error.code).toBe("MEDIA_DISABLED");

    const byRole = async (cookie: string) =>
      (await request(app).get("/api/me/media/status").set("Cookie", cookie)).body.data;
    const c = await byRole(customer.cookie);
    expect(c).toMatchObject({ uploadEnabled: true, reason: null, coverAllowed: false });
    expect(c.limits.avatar).toEqual({ minWidth: 256, minHeight: 256 });
    expect(c.limits.cover).toEqual({ minWidth: 1200, minHeight: 400 });
    expect((await byRole(staff.cookie)).coverAllowed).toBe(true);
    expect((await byRole(admin.cookie)).coverAllowed).toBe(true);
    const demoStatus = await request(miniApp({ isDemo: async () => true }))
      .get("/api/me/media/status")
      .set("Cookie", customer.cookie);
    expect(demoStatus.body.data.reason).toBe("DEMO_READONLY");
    expect(JSON.stringify(c)).not.toMatch(/cloud/i);
  });

  it("TC-890 / TC-891: limiter chung avatar + cover, độc lập với ảnh cụm sân", async () => {
    const a = miniApp({ limiter: createProfileMediaLimiter(2) });
    const jpeg = await jpegImage(1400, 500);
    expect((await upload(staff.cookie, "avatar", jpeg, a)).status).toBe(200);
    expect((await upload(staff.cookie, "cover", jpeg, a)).status).toBe(200);
    const third = await upload(staff.cookie, "avatar", jpeg, a);
    expect(third.status).toBe(429);
    expect(third.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút",
    });
    // bộ đếm ảnh cụm sân không bị ảnh hưởng
    expect((await photoReq(admin.cookie, jpeg)).status).toBe(201);
  });

  it("L-3: DELETE avatar / cover qua limiter chung (sau demoGuard): vượt giới hạn → 429, demo không tốn lượt", async () => {
    const a = miniApp({ limiter: createProfileMediaLimiter(2) });
    expect(
      (await request(a).delete("/api/me/media/avatar").set("Cookie", staff.cookie)).status,
    ).toBe(200);
    expect(
      (await request(a).delete("/api/me/media/cover").set("Cookie", staff.cookie)).status,
    ).toBe(200);
    const third = await request(a).delete("/api/me/media/avatar").set("Cookie", staff.cookie);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("TOO_MANY_REQUESTS");

    const demo = miniApp({
      limiter: createProfileMediaLimiter(1),
      isDemo: async () => true,
      demoGuard: (_req, res) => {
        res.status(403).json({ error: { code: "DEMO_ACCOUNT_READONLY", message: "x" } });
      },
    });
    for (let i = 0; i < 3; i++) {
      const r = await request(demo).delete("/api/me/media/avatar").set("Cookie", customer.cookie);
      expect(r.status).toBe(403);
    }
  });

  it("review #2: status có readonly = tài khoản demo, kể cả khi kho ảnh tắt", async () => {
    const get = async (a: express.Express) =>
      (await request(a).get("/api/me/media/status").set("Cookie", customer.cookie)).body.data;
    expect((await get(app)).readonly).toBe(false);
    expect(await get(miniApp({ isDemo: async () => true }))).toMatchObject({
      readonly: true,
      reason: "DEMO_READONLY",
    });
    expect(await get(miniApp({ storage: null, isDemo: async () => true }))).toMatchObject({
      readonly: true,
      uploadEnabled: false,
      reason: "DISABLED",
    });
  });

  it("TC-892: đang tải ảnh khác (khoá chung) → 429 MEDIA_UPLOAD_IN_PROGRESS", async () => {
    const lock = createMediaLock();
    const a = miniApp({ lock });
    const jpeg = await jpegImage(600, 600);
    fake.delayNextUpload(400);
    const first = upload(customer.cookie, "avatar", jpeg, a).then((r) => r);
    await new Promise((r) => setTimeout(r, 150));
    const second = await upload(customer.cookie, "avatar", jpeg, a);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("MEDIA_UPLOAD_IN_PROGRESS");
    expect((await first).status).toBe(200);
  });
});

describe("PublicUser và dọn dẹp", () => {
  it("TC-897: ảnh DETACHED / sai loại gắn thẳng DB → avatarUrl null", async () => {
    const detached = await createAsset({
      uploadedById: customer.user.id,
      purpose: MediaPurpose.USER_AVATAR,
      status: MediaStatus.DETACHED,
    });
    await prisma.user.update({
      where: { id: customer.user.id },
      data: { avatarMediaId: detached.id },
    });
    let res = await request(app).get("/api/auth/me").set("Cookie", customer.cookie);
    expect(res.body.data.avatarUrl).toBeNull();
    const wrong = await createAsset({
      uploadedById: customer.user.id,
      purpose: MediaPurpose.VENUE_PHOTO,
      status: MediaStatus.ATTACHED,
    });
    await prisma.user.update({
      where: { id: customer.user.id },
      data: { avatarMediaId: wrong.id },
    });
    res = await request(app).get("/api/auth/me").set("Cookie", customer.cookie);
    expect(res.body.data.avatarUrl).toBeNull();
  });

  it("TC-896: mọi response cùng dạng PublicUser, không lộ storageKey / mediaId", async () => {
    const res = await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    expect(Object.keys(res.body.data).sort()).toEqual([
      "avatarUrl",
      "birthDate",
      "coverUrl",
      "email",
      "gender",
      "id",
      "name",
      "phone",
      "role",
    ]);
    const text = JSON.stringify(res.body);
    for (const bad of ["storageKey", "mediaId", "provider", "passwordHash", "tokenVersion"]) {
      expect(text).not.toContain(bad);
    }
  });

  it("TC-898: job dọn xoá ảnh DETACHED / PENDING quá 24 giờ, giữ ảnh đang dùng", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const old = new Date(Date.now() - 25 * 3_600_000);
    const detached = await createAsset({
      uploadedById: customer.user.id,
      purpose: MediaPurpose.USER_AVATAR,
      status: MediaStatus.DETACHED,
      detachedAt: old,
      createdAt: old,
    });
    const pending = await createAsset({
      uploadedById: customer.user.id,
      purpose: MediaPurpose.USER_AVATAR,
      status: MediaStatus.PENDING,
      createdAt: old,
    });
    await runMediaMaintenance(fake);
    const left = await assetsOf(customer.user.id);
    expect(left.map((r) => r.id)).not.toContain(detached.id);
    expect(left.map((r) => r.id)).not.toContain(pending.id);
    expect(left.filter((r) => r.status === MediaStatus.ATTACHED)).toHaveLength(1);
  });

  it("TC-899: xoá cứng ảnh đang được users trỏ tới → cột về NULL", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const row = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    await prisma.mediaAsset.delete({ where: { id: row.avatarMediaId ?? 0 } });
    const res = await request(app).get("/api/auth/me").set("Cookie", customer.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toBeNull();
  });
});

describe("TC-885: API khác không lộ dữ liệu hồ sơ", () => {
  it("/api/venues không có avatarUrl / birthDate", async () => {
    const res = await request(app).get("/api/venues");
    expect(JSON.stringify(res.body)).not.toMatch(/avatarUrl|birthDate|coverUrl|gender/);
  });
});

describe("TC-889: ảnh PENDING mất trước transaction gắn", () => {
  it("job dọn nhận ảnh giữa chừng → 502 MEDIA_STORAGE_FAILED, rollback, avatar cũ giữ nguyên", async () => {
    await upload(customer.cookie, "avatar", await jpegImage(600, 600));
    const before = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    const original = prisma.$transaction.bind(prisma) as (...a: unknown[]) => Promise<unknown>;
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (
      ...args: unknown[]
    ) => {
      // Ảnh mới vừa lên PENDING; job dọn "nhận" mất nó trước khi transaction gắn chạy
      await prisma.mediaAsset.updateMany({
        where: { uploadedById: customer.user.id, status: MediaStatus.PENDING },
        data: { status: MediaStatus.DELETING },
      });
      return original(...args);
    }) as never);
    try {
      const res = await upload(customer.cookie, "avatar", await jpegImage(500, 500));
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe("MEDIA_STORAGE_FAILED");
    } finally {
      spy.mockRestore();
    }
    const after = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(after.avatarMediaId).toBe(before.avatarMediaId);
    const rows = await assetsOf(customer.user.id);
    expect(rows.filter((r) => r.status === MediaStatus.ATTACHED).map((r) => r.id)).toEqual([
      before.avatarMediaId,
    ]);
  });
});

describe("TC-902: không deadlock khi tải avatar song song với việc khác của cùng khách", () => {
  it("POST avatar ‖ PATCH /api/me ‖ đổi mật khẩu ‖ đặt sân × 20 vòng: không 500, không 1213", async () => {
    const a = await clusterA();
    const jpeg = await jpegImage(300, 300);
    for (let round = 0; round < 20; round++) {
      const c = await createCustomer();
      const me = await sessionWithCookie(c.user);
      const day = new Date(Date.now() + (2 + (round % 10)) * 86_400_000 + 7 * 3_600_000);
      const results = await Promise.all([
        upload(me.cookie, "avatar", jpeg),
        request(app)
          .patch("/api/me")
          .set("Cookie", me.cookie)
          .send({ name: `Khách ${round}` }),
        request(app)
          .post("/api/me/password")
          .set("Cookie", me.cookie)
          .send({
            currentPassword: TEST_PASSWORD,
            newPassword: `${TEST_PASSWORD}${round}`,
            confirmPassword: `${TEST_PASSWORD}${round}`,
          }),
        postBookingBody(
          me.cookie,
          bookingBody(
            a.s1.id,
            day.toISOString().slice(0, 10),
            `${String(6 + (round % 12)).padStart(2, "0")}:00`,
          ),
        ),
      ]);
      for (const r of results) {
        expect(r.status, JSON.stringify(r.body)).toBeLessThan(500);
      }
      // Cuối vòng: tối đa 1 ảnh ATTACHED và cột trỏ đúng ảnh đó
      const rows = await prisma.mediaAsset.findMany({ where: { uploadedById: c.user.id } });
      const attached = rows.filter((r) => r.status === MediaStatus.ATTACHED);
      expect(attached.length).toBeLessThanOrEqual(1);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: c.user.id } });
      expect(row.avatarMediaId).toBe(attached[0]?.id ?? null);
    }
  }, 180_000);
});

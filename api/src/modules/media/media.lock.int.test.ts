import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { fake, jpegImage, mediaApp, photoReq } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie } from "../../../test/venueFixtures";
import { createMediaLock } from "./media.lock";

// media-upload TC-714..716, TC-748: khoá đang xử lý theo tài khoản và toàn hệ thống. Cần MySQL test.

let a = "";
let b = "";
let c = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  a = (await createUserWithCookie(Role.ADMIN)).cookie;
  b = (await createUserWithCookie(Role.ADMIN)).cookie;
  c = (await createUserWithCookie(Role.ADMIN)).cookie;
});
beforeEach(async () => {
  fake.reset();
  await prisma.mediaAsset.deleteMany({});
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-714: mỗi tài khoản 1 lần đang xử lý", () => {
  it("2 request song song → một 201, một 429 MEDIA_UPLOAD_IN_PROGRESS; sau đó 201", async () => {
    const lock = createMediaLock();
    const app = mediaApp({ lock });
    const jpeg = await jpegImage();
    fake.delayNextUpload(400); // giữ request đầu đủ lâu
    const first = photoReq(a, jpeg, app).then((r) => r);
    await new Promise((r) => setTimeout(r, 150));
    const second = await photoReq(a, jpeg, app);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("MEDIA_UPLOAD_IN_PROGRESS");
    expect((await first).status).toBe(201);
    expect(lock.size).toBe(0);
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
  });
});

describe("TC-715: mọi kết quả đều nhả khoá", () => {
  it("415, 413, 502 xong đều tải lại được", async () => {
    const lock = createMediaLock();
    const app = mediaApp({ lock });
    const jpeg = await jpegImage();
    expect((await photoReq(a, Buffer.from("rac"), app)).status).toBe(415);
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
    const big = Buffer.concat([jpeg, Buffer.alloc(5_242_880)]);
    expect((await photoReq(a, big, app)).status).toBe(413);
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
    fake.failNext("upload");
    expect((await photoReq(a, jpeg, app)).status).toBe(502);
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
    expect(lock.size).toBe(0);
  });
});

describe("TC-716: trần toàn hệ thống", () => {
  it("trần 2, 3 tài khoản song song → có 503 SERVER_BUSY, còn lại 201, không 500", async () => {
    const lock = createMediaLock(2);
    const app = mediaApp({ lock });
    const jpeg = await jpegImage();
    fake.delayNextUpload(800, 2);
    const first = photoReq(a, jpeg, app).then((r) => r);
    const second = photoReq(b, jpeg, app).then((r) => r);
    await new Promise((r) => setTimeout(r, 300));
    const third = await photoReq(c, jpeg, app);
    expect(third.status).toBe(503);
    expect(third.body.error.code).toBe("SERVER_BUSY");
    const done = await Promise.all([first, second]);
    expect(done.map((r) => r.status)).toEqual([201, 201]);
    expect(lock.size).toBe(0);
  });
});

describe("TC-748: hai tài khoản tải song song", () => {
  it("cả hai 201, mediaId và storage_key khác nhau", async () => {
    const app = mediaApp({ lock: createMediaLock(2) });
    const jpeg = await jpegImage();
    const [r1, r2] = await Promise.all([photoReq(a, jpeg, app), photoReq(b, jpeg, app)]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect(r1.body.data.mediaId).not.toBe(r2.body.data.mediaId);
    const rows = await prisma.mediaAsset.findMany({});
    expect(new Set(rows.map((r) => r.storageKey)).size).toBe(2);
  });
});

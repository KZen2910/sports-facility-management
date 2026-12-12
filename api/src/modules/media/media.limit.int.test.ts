import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { fake, jpegImage, mediaApp, photoReq } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie } from "../../../test/venueFixtures";
import { createMediaLimiter } from "./media.rateLimit";

// media-upload TC-712, TC-713: rate limit theo tài khoản, thứ tự middleware. Cần MySQL test.

let a = "";
let b = "";
let customer = "";
let demo = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  a = (await createUserWithCookie(Role.ADMIN)).cookie;
  b = (await createUserWithCookie(Role.ADMIN)).cookie;
  customer = (await createUserWithCookie(Role.CUSTOMER)).cookie;
  demo = (await createUserWithCookie(Role.ADMIN)).cookie;
});
beforeEach(() => fake.reset());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-712: 30 lần / 15 phút / tài khoản (limiter nhỏ 3 lượt)", () => {
  it("lần 4 → 429; lượt lỗi 415 vẫn đếm; tài khoản khác cùng IP vẫn tải được", async () => {
    const app = mediaApp({ limiter: createMediaLimiter(3) });
    const jpeg = await jpegImage();
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
    expect((await photoReq(a, Buffer.from("khong phai anh"), app)).status).toBe(415);
    expect((await photoReq(a, jpeg, app)).status).toBe(201);
    const fourth = await photoReq(a, jpeg, app);
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(fourth.body.error.message).toBe("Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút");
    expect((await photoReq(b, jpeg, app)).status).toBe(201);
  });
});

describe("TC-713: 401 / 403 / demo / 503 không tốn lượt limiter", () => {
  it("khách, demo, storage null gọi 5 lần rồi ADMIN vẫn tải đủ 3 lần trước khi 429", async () => {
    const jpeg = await jpegImage();
    const limiter = createMediaLimiter(3);
    const demoGuard: NonNullable<Parameters<typeof mediaApp>[0]>["demoGuard"] = async (
      req,
      _res,
      next,
    ) => {
      if (req.headers.cookie === demo) {
        const { demoAccountReadonly } = await import("../../lib/errors");
        throw demoAccountReadonly();
      }
      next();
    };
    const app = mediaApp({ limiter, demoGuard });
    for (let i = 0; i < 5; i++) {
      expect((await photoReq(customer, jpeg, app)).status).toBe(403);
      expect((await photoReq(undefined, jpeg, app)).status).toBe(401);
    }
    const disabled = mediaApp({ limiter, storage: null });
    for (let i = 0; i < 5; i++) expect((await photoReq(a, jpeg, disabled)).status).toBe(503);
    for (let i = 0; i < 5; i++) expect((await photoReq(demo, jpeg, app)).status).toBe(403);

    for (let i = 0; i < 3; i++) expect((await photoReq(a, jpeg, app)).status).toBe(201);
    expect((await photoReq(a, jpeg, app)).status).toBe(429);
    expect(fake.uploadCalls).toBe(3);
  });
});

import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { MediaStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createStoredAsset, fake } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie, createVenue } from "../../../test/venueFixtures";
import { runMediaMaintenance } from "./media.maintenance";

// media-upload TC-746, TC-747: đua giữa job dọn và lưu cụm / giữa nhiều instance job. Cần MySQL test.

let admin: Awaited<ReturnType<typeof createUserWithCookie>>;
const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createUserWithCookie(Role.ADMIN);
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

describe("TC-746: lưu cụm gắn lại ảnh DETACHED > 24 giờ đua với job dọn", () => {
  it("20 vòng: hoặc PUT thắng (200, file còn) hoặc job thắng (ảnh mất, PUT 400); không bao giờ ATTACHED mà file đã xoá", async () => {
    const venue = await createVenue();
    let putWins = 0;
    let jobWins = 0;
    for (let i = 0; i < 20; i++) {
      const m = await createStoredAsset({
        uploadedById: admin.user.id,
        status: MediaStatus.DETACHED,
        ownerId: venue.id,
        createdAt: ago(40 * HOUR),
        detachedAt: ago(25 * HOUR),
      });
      const [res] = await Promise.all([
        request(app)
          .put(`/api/admin/venues/${venue.id}`)
          .set("Cookie", admin.cookie)
          .send({
            name: venue.name,
            slug: venue.slug,
            address: "12 Lê Lợi, Q1",
            openTime: "06:00",
            closeTime: "23:00",
            coverImage: { mediaId: m.id },
          })
          .then((r) => r),
        runMediaMaintenance(fake),
      ]);
      const row = await prisma.mediaAsset.findUnique({ where: { id: m.id } });
      if (res.status === 200) {
        putWins++;
        expect(row?.status).toBe(MediaStatus.ATTACHED);
        expect(fake.has(m.storageKey)).toBe(true);
      } else {
        jobWins++;
        expect(res.status).toBe(400);
        expect(row).toBeNull();
        expect(fake.has(m.storageKey)).toBe(false);
      }
      // dọn cho vòng sau
      await prisma.venue.update({ where: { id: venue.id }, data: { coverImage: null } });
      await prisma.mediaAsset.deleteMany({ where: { id: m.id } });
    }
    expect(putWins + jobWins).toBe(20);
  }, 60_000);
});

describe("TC-747: nhiều instance chạy job cùng lúc", () => {
  it("3 lần chạy đồng thời, 10 ảnh quá hạn → mỗi ảnh xoá đúng 1 lần, không dòng kẹt DELETING", async () => {
    for (let i = 0; i < 10; i++) {
      await createStoredAsset({ uploadedById: admin.user.id, createdAt: ago(30 * HOUR) });
    }
    const results = await Promise.all([
      runMediaMaintenance(fake),
      runMediaMaintenance(fake),
      runMediaMaintenance(fake),
    ]);
    expect(results.reduce((n, r) => n + r.deleted, 0)).toBe(10);
    expect(results.every((r) => r.failed === 0)).toBe(true);
    expect(fake.deleteCalls).toBe(10);
    expect(await prisma.mediaAsset.count()).toBe(0);
    expect(fake.files.size).toBe(0);
  });
});

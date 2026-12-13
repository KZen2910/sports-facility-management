import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MediaStatus, Role } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createAsset, createStoredAsset, fake } from "../../../test/mediaFixtures";
import { cleanupVenueData, createUserWithCookie, createVenue } from "../../../test/venueFixtures";
import {
  MEDIA_MAINTENANCE_INTERVAL_MS,
  runMediaMaintenance,
  startMediaMaintenance,
} from "./media.maintenance";

// media-upload TC-754..764: job dọn ảnh. Cần MySQL test; storage là bản giả.

let userId = 0;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  userId = (await createUserWithCookie(Role.ADMIN)).user.id;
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

const exists = async (id: number) => (await prisma.mediaAsset.count({ where: { id } })) === 1;
const touch = (id: number, minutesAgo: number) =>
  prisma.$executeRaw`UPDATE media_assets SET updated_at = UTC_TIMESTAMP(3) - INTERVAL ${minutesAgo} MINUTE WHERE id = ${id}`;

describe("TC-754, TC-758: không đụng ảnh đang dùng", () => {
  it("TC-754: cụm ngừng hoạt động giữ ảnh ATTACHED dù cũ 1 năm", async () => {
    const venue = await createVenue({ isActive: false });
    const m = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.ATTACHED,
      ownerId: venue.id,
      createdAt: ago(365 * 24 * HOUR),
      attachedAt: ago(365 * 24 * HOUR),
    });
    const result = await runMediaMaintenance(fake);
    expect(result.deleted).toBe(0);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
      MediaStatus.ATTACHED,
    );
    expect(fake.has(m.storageKey)).toBe(true);
    // mở lại cụm: ảnh còn nguyên
    await prisma.venue.update({ where: { id: venue.id }, data: { isActive: true } });
    expect(await exists(m.id)).toBe(true);
  });

  it("TC-758: ATTACHED 1 năm và PENDING 1 giờ nguyên vẹn", async () => {
    const venue = await createVenue();
    const a = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.ATTACHED,
      ownerId: venue.id,
      createdAt: ago(365 * 24 * HOUR),
    });
    const p = await createStoredAsset({ uploadedById: userId, createdAt: ago(HOUR) });
    expect((await runMediaMaintenance(fake)).candidates).toBe(0);
    expect(await exists(a.id)).toBe(true);
    expect(await exists(p.id)).toBe(true);
  });
});

describe("TC-755..757, TC-761: mốc thời gian", () => {
  it("TC-755: PENDING 24 giờ 1 phút bị xoá (storage + DB), 23 giờ 59 phút giữ", async () => {
    const old = await createStoredAsset({
      uploadedById: userId,
      createdAt: ago(24 * HOUR + MINUTE),
    });
    const fresh = await createStoredAsset({
      uploadedById: userId,
      createdAt: ago(24 * HOUR - MINUTE),
    });
    await runMediaMaintenance(fake);
    expect(await exists(old.id)).toBe(false);
    expect(fake.has(old.storageKey)).toBe(false);
    expect(await exists(fresh.id)).toBe(true);
    expect(fake.has(fresh.storageKey)).toBe(true);
  });

  it("TC-756: DETACHED tính từ detached_at (25 giờ xoá, 23 giờ giữ), không từ created_at", async () => {
    const venue = await createVenue();
    const longAgo = ago(1000 * HOUR);
    const gone = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.DETACHED,
      ownerId: venue.id,
      createdAt: longAgo,
      detachedAt: ago(25 * HOUR),
    });
    const kept = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.DETACHED,
      ownerId: venue.id,
      createdAt: longAgo,
      detachedAt: ago(23 * HOUR),
    });
    await runMediaMaintenance(fake);
    expect(await exists(gone.id)).toBe(false);
    expect(await exists(kept.id)).toBe(true);
  });

  it("TC-757: UPLOADING 61 / 59 phút; DELETING 11 / 9 phút", async () => {
    const up61 = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.UPLOADING,
      createdAt: ago(61 * MINUTE),
    });
    const up59 = await createStoredAsset({
      uploadedById: userId,
      status: MediaStatus.UPLOADING,
      createdAt: ago(59 * MINUTE),
    });
    const del11 = await createStoredAsset({ uploadedById: userId, status: MediaStatus.DELETING });
    const del9 = await createStoredAsset({ uploadedById: userId, status: MediaStatus.DELETING });
    await touch(del11.id, 11);
    await touch(del9.id, 9);
    await runMediaMaintenance(fake);
    expect(await exists(up61.id)).toBe(false);
    expect(await exists(up59.id)).toBe(true);
    expect(await exists(del11.id)).toBe(false);
    expect(await exists(del9.id)).toBe(true);
  });

  it("TC-761: file không còn trên storage (not_found) vẫn xoá dòng, không lỗi", async () => {
    const m = await createAsset({ uploadedById: userId, createdAt: ago(25 * HOUR) });
    const result = await runMediaMaintenance(fake);
    expect(result).toMatchObject({ deleted: 1, failed: 0 });
    expect(await exists(m.id)).toBe(false);
  });
});

describe("TC-759, TC-760: lô 50, lỗi từng ảnh độc lập", () => {
  it("TC-759: 80 ảnh quá hạn → lần 1 đúng 50, lần 2 đúng 30", async () => {
    await prisma.mediaAsset.createMany({
      data: Array.from({ length: 80 }, (_, i) => ({
        purpose: "VENUE_PHOTO" as const,
        status: MediaStatus.PENDING,
        provider: "fake",
        storageKey: `sfm/test/venue-photo/batch-${Date.now()}-${i}`,
        url: `https://res.cloudinary.com/fake-cloud/image/upload/batch-${i}.webp`,
        width: 1600,
        height: 1000,
        bytes: 1000,
        format: "webp",
        uploadedById: userId,
        createdAt: ago(30 * HOUR),
      })),
    });
    expect((await runMediaMaintenance(fake)).deleted).toBe(50);
    expect(await prisma.mediaAsset.count()).toBe(30);
    expect((await runMediaMaintenance(fake)).deleted).toBe(30);
    expect(await prisma.mediaAsset.count()).toBe(0);
  });

  it("TC-760, TC-764: 1 ảnh xoá lỗi giữ DELETING, 2 ảnh còn lại vẫn xoá; vòng sau xoá được; log chỉ có tên lỗi", async () => {
    const [a, b, c] = [
      await createStoredAsset({ uploadedById: userId, createdAt: ago(30 * HOUR) }),
      await createStoredAsset({ uploadedById: userId, createdAt: ago(30 * HOUR) }),
      await createStoredAsset({ uploadedById: userId, createdAt: ago(30 * HOUR) }),
    ];
    fake.failNext("delete");
    const logs = captureLogs();
    const first = await runMediaMaintenance(fake);
    logs.stop();
    expect(first).toMatchObject({ deleted: 2, failed: 1 });
    const stuck = await prisma.mediaAsset.findMany({});
    expect(stuck).toHaveLength(1);
    expect(stuck[0]?.status).toBe(MediaStatus.DELETING);
    expect(fake.has(stuck[0]?.storageKey ?? "")).toBe(true);
    expect([a.id, b.id, c.id]).toContain(stuck[0]?.id);

    // DELETING mới (chưa quá 10 phút) chưa được thử lại
    expect((await runMediaMaintenance(fake)).candidates).toBe(0);
    await touch(stuck[0]?.id ?? 0, 11);
    expect((await runMediaMaintenance(fake)).deleted).toBe(1);
    expect(await prisma.mediaAsset.count()).toBe(0);

    const text = logs.lines.join("\n");
    expect(text).toContain("media.maintenance");
    expect(text).not.toMatch(/api_secret|signature|https?:\/\/res\.cloudinary/i);
  });
});

describe("TC-762, TC-763: chưa bật dịch vụ ảnh, khởi động", () => {
  it("TC-762: storage null → không chạy, không ném lỗi, không đổi DB", async () => {
    const m = await createAsset({ uploadedById: userId, createdAt: ago(30 * HOUR) });
    expect(await runMediaMaintenance(null)).toEqual({ candidates: 0, deleted: 0, failed: 0 });
    const job = startMediaMaintenance(null);
    expect(await job.tick()).toBe(false);
    job.stop();
    expect(await exists(m.id)).toBe(true);
  });

  describe("TC-763", () => {
    afterEach(() => vi.useRealTimers());

    it("interval 60 phút + unref; lỗi DB bị bắt, tiến trình không sập", async () => {
      vi.useFakeTimers();
      const run = vi.fn().mockRejectedValueOnce(new Error("DB down")).mockResolvedValue(undefined);
      const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
      const job = startMediaMaintenance(fake, MEDIA_MAINTENANCE_INTERVAL_MS, run);
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60 * 60_000);
      const timer = setIntervalSpy.mock.results[0]?.value as NodeJS.Timeout;
      expect(timer.hasRef()).toBe(false); // unref()
      await vi.advanceTimersByTimeAsync(MEDIA_MAINTENANCE_INTERVAL_MS);
      await vi.advanceTimersByTimeAsync(MEDIA_MAINTENANCE_INTERVAL_MS);
      expect(run).toHaveBeenCalledTimes(2);
      job.stop();
      setIntervalSpy.mockRestore();
    });

    it("chạy một lần sau firstRunDelayMs khi khởi động; null thì không chạy", async () => {
      vi.useFakeTimers();
      const run = vi.fn().mockResolvedValue(undefined);
      const job = startMediaMaintenance(fake, MEDIA_MAINTENANCE_INTERVAL_MS, run, 3 * 60_000);
      await vi.advanceTimersByTimeAsync(3 * 60_000 - 1);
      expect(run).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(run).toHaveBeenCalledTimes(1);
      job.stop();

      const none = vi.fn().mockResolvedValue(undefined);
      const job2 = startMediaMaintenance(fake, MEDIA_MAINTENANCE_INTERVAL_MS, none, null);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(none).not.toHaveBeenCalled();
      job2.stop();
    });

    it("app.ts không tự khởi động job (chỉ server.ts)", async () => {
      const appSrc = readFileSync(path.resolve(__dirname, "../../app.ts"), "utf8");
      const serverSrc = readFileSync(path.resolve(__dirname, "../../server.ts"), "utf8");
      expect(appSrc).not.toMatch(/startMediaMaintenance|media\.maintenance/);
      expect(serverSrc).toMatch(/startMediaMaintenance\(\)/);
    });
  });
});

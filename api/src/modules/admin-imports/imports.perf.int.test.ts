import { deleteBookings } from "../../../test/bookingCleanup";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  confirmReq,
  fMax,
  importWorld,
  previewReq,
  resetVenue,
} from "../../../test/importFixtures";
import { bombSheetFile } from "../../../test/importXlsx";
import { at, postBooking } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { previewStore } from "./imports.store";

// excel-import TC-J10..J12 (hiệu năng, Int). Ghi số đo ra stdout để báo cáo.

let w: ImportWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  await deleteBookings({ where: { court: { venueId: w.venue.id } } });
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const MB = 1024 * 1024;

describe("excel-import TC-J10: F-MAX (50 sân, 2.000 khung)", () => {
  it("xem trước < 2 giây, xác nhận (cả request) < 2,5 giây, lặp 5 lần", async () => {
    const file = fMax(w.pick.name);
    const previews: number[] = [];
    const confirms: number[] = [];
    for (let i = 0; i < 5; i++) {
      await resetVenue(w.venue, w.pick.id);
      const t0 = performance.now();
      const res = await previewReq(w.QL.cookie, w.venue.id, file);
      previews.push(performance.now() - t0);
      expect(res.status).toBe(200);
      expect(res.body.data.summary).toMatchObject({ courtsCreated: 50, rulesWritten: 2000 });
      const t1 = performance.now();
      const conf = await confirmReq(w.QL.cookie, { previewId: res.body.data.previewId });
      confirms.push(performance.now() - t1);
      expect(conf.status).toBe(200);
      expect(await prisma.priceRule.count({ where: { court: { venueId: w.venue.id } } })).toBe(
        35 + 2000,
      );
    }
    const fmt = (a: number[]) => a.map((x) => Math.round(x)).join(", ");
    console.log(`[perf] preview ms: ${fmt(previews)}; confirm ms: ${fmt(confirms)}`);
    for (const ms of previews) expect(ms).toBeLessThan(2000);
    for (const ms of confirms) expect(ms).toBeLessThan(2500);
  });
});

describe("excel-import TC-J11: bom 30 MB không làm chậm server", () => {
  it("/api/health < 200 ms trong lúc đọc, RSS tăng < 64 MB, không 5xx", async () => {
    const bomb = bombSheetFile(30);
    global.gc?.();
    const rssBefore = process.memoryUsage().rss;
    const preview = previewReq(w.QL.cookie, w.venue.id, bomb).then((r) => r);
    const latencies: number[] = [];
    const statuses: number[] = [];
    let running = true;
    void preview.finally(() => (running = false));
    while (running) {
      const batch = await Promise.all(
        Array.from({ length: 10 }, async () => {
          const t = performance.now();
          const res = await request(app).get("/api/health");
          latencies.push(performance.now() - t);
          statuses.push(res.status);
        }),
      );
      void batch;
    }
    const res = await preview;
    const rssAfter = process.memoryUsage().rss;
    expect([413, 422]).toContain(res.status);
    const worst = Math.max(...latencies);
    console.log(
      `[perf] bomb 30 MB: ${res.status} ${res.body.error?.code}; health x${latencies.length} max ${Math.round(worst)} ms; RSS +${Math.round((rssAfter - rssBefore) / MB)} MB`,
    );
    expect(statuses.every((s) => s === 200)).toBe(true);
    expect(worst).toBeLessThan(200);
    expect(rssAfter - rssBefore).toBeLessThan(64 * MB);
  });
});

describe("excel-import TC-J12: confirm F-MAX song song đặt sân cùng cụm", () => {
  it("20 đơn vào sân khác của cụm: không 503, độ trễ lớn nhất < 3 giây", async () => {
    const id = (await previewReq(w.QL.cookie, w.venue.id, fMax(w.pick.name))).body.data
      .previewId as string;
    const days = Array.from({ length: 7 }, (_, d) => d);
    const bookings = Array.from({ length: 20 }, (_, i) => {
      const day = days[i % 7] ?? 0;
      const hour = 7 + Math.floor(i / 7) * 2;
      return async () => {
        const t = performance.now();
        const res = await postBooking(w.KH.cookie, w.venue.c2.id, at(day, hour), at(day, hour + 1));
        return { status: res.status, ms: performance.now() - t };
      };
    });
    const [conf, ...results] = await Promise.all([
      confirmReq(w.QL.cookie, { previewId: id }),
      ...bookings.map((run) => run()),
    ]);
    expect(conf.status).toBe(200);
    expect(results.every((r) => r.status !== 503 && r.status < 500)).toBe(true);
    const worst = Math.max(...results.map((r) => r.ms));
    console.log(`[perf] confirm F-MAX ∥ 20 bookings: max booking latency ${Math.round(worst)} ms`);
    expect(worst).toBeLessThan(3000);
  });
});

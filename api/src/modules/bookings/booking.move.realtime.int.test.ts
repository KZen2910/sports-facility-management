import { deleteBookings } from "../../../test/bookingCleanup";
import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  mkD123,
  moveBody,
  moveWorld,
  postMove,
  postUndo,
} from "../../../test/moveFixtures";
import { frames, hubIdle, listen, noFrames } from "../../../test/slotsFixtures";
import { type StreamHandle, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd real-time lưới công khai (BR-13): TC-098..TC-102. Dời / hoàn tác phát ngày cũ +
// ngày mới của cụm SAU commit, chỉ { scope, dates }; lỗi không phát.

let w: MoveWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
const DATES = (...dates: string[]) => JSON.stringify({ scope: "dates", dates });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
  ({ server, url } = await startServer());
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  for (const s of opened.splice(0)) s.close();
  publicHub.shutdown();
  publicHub.resetOptions();
  await hubIdle();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-098, TC-099, TC-101: dời và hoàn tác phát cả ngày cũ lẫn ngày mới", () => {
  it("TC-098, TC-101: dời 09/12 → 10/12 → đúng 1 khung { scope, dates } của cụm, không dữ liệu khác", async () => {
    const d = await mkD123(w);
    const s = await listen(url, w.A.slug, opened);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(200);
    expect(await frames(s)).toEqual([DATES("2026-12-09", "2026-12-10")]);
  });

  it("TC-099: hoàn tác phát lại cho cả hai ngày", async () => {
    const d = await mkD123(w);
    const moved = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
    );
    const s = await listen(url, w.A.slug, opened);
    const res = await postUndo(w.QL.cookie, d.id, { moveId: moved.body.data.move.id });
    expect(res.status).toBe(200);
    expect(await frames(s)).toEqual([DATES("2026-12-09", "2026-12-10")]);
  });

  it("TC-100: ngày mới ngoài cửa sổ [hôm nay, +13] → chỉ phát ngày cũ", async () => {
    const d = await mkD123(w);
    const s = await listen(url, w.A.slug, opened);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-28", "18:00")));
    expect(res.status).toBe(200);
    expect(await frames(s)).toEqual([DATES("2026-12-09")]);
  });

  it("cụm khác không nhận khung", async () => {
    const d = await mkD123(w);
    const other = await listen(url, w.B.slug, opened);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(200);
    await noFrames(other);
  });
});

describe("TC-102: dời lỗi không phát sự kiện", () => {
  it("409 / 422 / NO_CHANGE → không khung nào", async () => {
    const d = await mkD123(w);
    const s = await listen(url, w.A.slug, opened);
    const cases = [
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00"), "1"), // PRICE_CHANGED
      moveBody(d, to(w.A3.id, "2026-12-10", "18:00")), // SPORT_MISMATCH
      moveBody(d, to(w.A1.id, "2026-12-09", "18:00")), // NO_CHANGE
    ];
    for (const body of cases) {
      const res = await postMove(w.QL.cookie, d.id, body);
      expect(res.status).toBeGreaterThanOrEqual(409);
    }
    await noFrames(s);
  });
});

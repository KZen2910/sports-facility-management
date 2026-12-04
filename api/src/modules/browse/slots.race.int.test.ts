import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import type { SseSink } from "../../lib/realtime/sse";
import { postBookingBody, rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import {
  D,
  SLOTS_NOW,
  type SlotsWorld,
  frames,
  hubIdle,
  listen,
  newCustomer,
  slotBody,
  slotsWorld,
  sleep,
  wipeWorldBookings,
} from "../../../test/slotsFixtures";
import { type StreamHandle, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";

// realtime-slots: đặt trùng song song vẫn đúng 1 thành công và đúng 1 sự kiện (TC-B19, B20, B21).
// SSE chỉ báo, không đổi transaction / khoá dòng chống đặt trùng (ADR-0001).

let w: SlotsWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];
const DATES = (...dates: string[]) => JSON.stringify({ scope: "dates", dates });

const fakeSink = (): SseSink & { chunks: string[] } => {
  const chunks: string[] = [];
  return {
    chunks,
    write: (c: string) => (chunks.push(c), true),
    end: () => undefined,
    destroy: () => undefined,
    writableLength: 0,
    writableEnded: false,
    destroyed: false,
  };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  for (const c of [w.a1, w.a2, w.b1, w.o1]) {
    await prisma.priceRule.deleteMany({ where: { courtId: c.id } });
    await setRules(c.id, [rule("08:00", "22:00", 100_000)]);
  }
  ({ server, url } = await startServer());
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SLOTS_NOW);
});
afterEach(async () => {
  vi.useRealTimers();
  for (const s of opened.splice(0)) s.close();
  publicHub.shutdown();
  publicHub.resetOptions();
  await hubIdle();
  await wipeWorldBookings(w);
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("realtime-slots đặt trùng song song", () => {
  it("realtime-slots TC-B19: 2 request cùng sân cùng giờ chỉ 1 × 201, 1 × 409, DB 1 đơn, đúng 1 sự kiện", async () => {
    const [k1, k2] = [await newCustomer("Khách 1"), await newCustomer("Khách 2")];
    const onA = await listen(url, w.venueA.slug, opened);
    const body = slotBody(w.a1.id, D, "18:00", "19:00");
    const results = await Promise.all([
      postBookingBody(k1.cookie, body),
      postBookingBody(k2.cookie, body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe("BOOKING_CONFLICT");
    expect(await prisma.booking.count({ where: { courtId: w.a1.id } })).toBe(1);
    expect(await frames(onA)).toEqual([DATES(D)]);
  });

  it("realtime-slots TC-B20: 10 request song song, 20 người nghe: 1 × 201, 9 × 409, mỗi người nghe 1 khung", async () => {
    const sinks = Array.from({ length: 20 }, fakeSink);
    sinks.forEach((s, i) => publicHub.add(s, { topic: w.venueA.id, ipKey: `ip-${i}` }));
    const customers = await Promise.all(Array.from({ length: 10 }, () => newCustomer()));
    const body = slotBody(w.a1.id, D, "19:00", "20:00");
    const results = await Promise.all(customers.map((c) => postBookingBody(c.cookie, body)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect(results.some((r) => r.status >= 500)).toBe(false);
    await vi.waitFor(() => expect(sinks.every((s) => s.chunks.length >= 1)).toBe(true));
    await sleep(300);
    for (const s of sinks) expect(s.chunks).toEqual([`event: slots\ndata: ${DATES(D)}\n\n`]);
  });

  it("realtime-slots TC-K15: gửi lại cùng body ('Thử lại' sau khi mất phản hồi) → ALREADY_BOOKED, DB 1 đơn, đúng 1 sự kiện", async () => {
    const ka = await newCustomer("Khách thử lại");
    const onA = await listen(url, w.venueA.slug, opened);
    const body = slotBody(w.a1.id, D, "20:00", "21:00");
    const first = await postBookingBody(ka.cookie, body); // phản hồi lần 1 "bị mất" ở phía khách
    expect(first.status).toBe(201);
    const retry = await postBookingBody(ka.cookie, body);
    expect(retry.status).toBe(409);
    expect(retry.body.error.code).toBe("ALREADY_BOOKED");
    expect(await prisma.booking.count({ where: { courtId: w.a1.id, userId: ka.user.id } })).toBe(1);
    expect(await frames(onA)).toEqual([DATES(D)]);
  });

  it("realtime-slots TC-K15: 'Thử lại' song song với lần gửi gốc (cùng khách) vẫn chỉ 1 đơn, không lỗi 5xx", async () => {
    const ka = await newCustomer("Khách gửi đôi");
    const body = slotBody(w.a2.id, D, "20:00", "21:00");
    const results = await Promise.all([
      postBookingBody(ka.cookie, body),
      postBookingBody(ka.cookie, body),
    ]);
    expect(results.some((r) => r.status >= 500)).toBe(false);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await prisma.booking.count({ where: { courtId: w.a2.id, userId: ka.user.id } })).toBe(1);
  });

  it("realtime-slots TC-B21: đặt chuỗi trùng song song khi có người nghe vẫn chỉ 1 chuỗi, 1 sự kiện", async () => {
    const onA = await listen(url, w.venueA.slug, opened);
    const customers = await Promise.all(Array.from({ length: 3 }, () => newCustomer()));
    const body = seriesBody(w.a2.id, D, "18:00", 60, 4);
    const results = await Promise.all(customers.map((c) => postRecurring(c.cookie, body)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await prisma.recurringBooking.count({ where: { courtId: w.a2.id } })).toBe(1);
    expect(await frames(onA)).toEqual([DATES("2026-12-12", "2026-12-19")]);
  });
});

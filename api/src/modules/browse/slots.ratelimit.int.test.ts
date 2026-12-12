import type { Server } from "node:http";
import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { errorHandler } from "../../middlewares/errorHandler";
import { bookingRouter } from "../bookings/booking.routes";
import { withSessionIpLimit } from "../chat/chat.rateLimit";
import { chatRouter } from "../chat/chat.routes";
import { publicVenueRouter } from "./browse.routes";
import { ensureTestDatabase } from "../../../test/db";
import { createCustomer, rule, setRules } from "../../../test/bookingFixtures";
import {
  SLOTS_NOW,
  type SlotsWorld,
  hubIdle,
  slotBody,
  slotsWorld,
  sleep,
  startExpress,
  streamPath,
  wipeWorldBookings,
  D,
} from "../../../test/slotsFixtures";
import { type StreamHandle, openStreamAt, startServer, stopServer } from "../../../test/sse";
import { vietnamDateString } from "../../utils/time";
import { cleanupVenueData } from "../../../test/venueFixtures";
import {
  SLOTS_GRID_LIMIT,
  SLOTS_STREAM_LIMIT,
  createSlotsGridLimiter,
  availabilityGate,
  createInflightGate,
  createSlotsStreamLimiter,
  withSlotsIpLimit,
} from "./slots.rateLimit";

// realtime-slots: bộ đếm riêng cho lưới và luồng, không chặn đặt sân (TC-F01..F08, F10). Dựng app
// mini giống app.ts nhưng với hạn mức nhỏ; "mức chung" là limiter thật cỡ 300 hoặc nhỏ hơn.

let w: SlotsWorld;
const opened: StreamHandle[] = [];
const servers: Server[] = [];

const limiter = (limit: number, windowMs = 15 * 60_000): RequestHandler =>
  createRateLimiter({ windowMs, limit, message: "Bạn thử quá nhiều lần" });

// grid thật chạy qua publicVenueRouter (DB); stubGrid trả 200 ngay cho test cần hàng trăm lượt
const miniApp = (opts: {
  global: RequestHandler;
  grid: RequestHandler;
  stream: RequestHandler;
  stubGrid?: boolean;
}) => {
  const a = express();
  a.set("trust proxy", 1);
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api", withSlotsIpLimit(withSessionIpLimit(opts.global), opts.grid, opts.stream));
  if (opts.stubGrid) {
    a.get("/api/venues/:slug/availability", (_req, res) => {
      res.json({ ok: true });
    });
  }
  a.use("/api/venues", publicVenueRouter);
  a.use("/api/bookings", bookingRouter);
  a.use("/api/chat", chatRouter);
  a.use(errorHandler);
  return a;
};

const serve = async (a: express.Express) => {
  const started = await startExpress(a);
  servers.push(started.server);
  return started;
};
const gridPath = () => `/api/venues/${w.venueA.slug}/availability?date=${D}`;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  for (const c of [w.a1, w.a2, w.b1, w.o1]) {
    await prisma.priceRule.deleteMany({ where: { courtId: c.id } });
    await setRules(c.id, [rule("08:00", "22:00", 100_000)]);
  }
});
afterEach(async () => {
  vi.useRealTimers();
  for (const s of opened.splice(0)) s.close();
  publicHub.shutdown();
  publicHub.resetOptions();
  await hubIdle();
  for (const s of servers.splice(0)) await stopServer(s);
  await wipeWorldBookings(w);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("realtime-slots rate limit riêng", () => {
  it("realtime-slots TC-F01: 400 lượt lưới từ một IP không tính vào mức chung 300", async () => {
    const a = miniApp({
      global: limiter(300),
      grid: createSlotsGridLimiter(1500),
      stream: createSlotsStreamLimiter(60),
      stubGrid: true,
    });
    const agent = request(a);
    for (let i = 0; i < 400; i++) {
      const res = await agent.get("/api/venues/x/availability?date=2026-12-12");
      if (res.status !== 200) throw new Error(`lượt ${i + 1}: ${res.status}`);
    }
    // Mức chung vẫn nguyên 300: route khác dùng được tới lượt 300 rồi mới 429
    let ok = 0;
    for (let i = 0; i < 301; i++) {
      if ((await agent.get("/api/sports")).status !== 429) ok++;
    }
    expect(ok).toBeLessThanOrEqual(300);
    expect(ok).toBeGreaterThanOrEqual(299);
  });

  it("realtime-slots TC-F02: cạn bộ đếm lưới thì lưới 429 nhưng đặt sân vẫn được", async () => {
    const a = miniApp({
      global: limiter(300),
      grid: createSlotsGridLimiter(3),
      stream: createSlotsStreamLimiter(60),
    });
    const agent = request(a);
    // Lưới so ngày D với "bây giờ": phải giả đồng hồ trước khi gọi lưới
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SLOTS_NOW);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await agent.get(gridPath())).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    const last = await agent.get(gridPath());
    expect(last.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(last.headers["cache-control"]).toBe("no-store");

    const ka = await createCustomer();
    const booked = await agent
      .post("/api/bookings")
      .set("Cookie", ka.cookie)
      .send(slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(booked.status).toBe(201);
    expect((await agent.get("/api/bookings").set("Cookie", ka.cookie)).status).not.toBe(429);
  });

  it("realtime-slots TC-F03, TC-F06: cạn bộ đếm luồng chỉ chặn luồng; IP khác không bị ảnh hưởng", async () => {
    const a = miniApp({
      global: limiter(300),
      grid: createSlotsGridLimiter(1500),
      stream: createSlotsStreamLimiter(2),
    });
    const { url } = await serve(a);
    const open = async (ip: string) => {
      const s = await openStreamAt(url, streamPath(w.venueA.slug), undefined, {
        "X-Forwarded-For": ip,
      });
      opened.push(s);
      return s.status;
    };
    expect([await open("10.0.0.1"), await open("10.0.0.1"), await open("10.0.0.1")]).toEqual([
      200, 200, 429,
    ]);
    expect(await open("10.0.0.2")).toBe(200);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SLOTS_NOW);
    const ka = await createCustomer();
    const forwarded = { "X-Forwarded-For": "10.0.0.1" };
    const booked = await request(a)
      .post("/api/bookings")
      .set(forwarded)
      .set("Cookie", ka.cookie)
      .send(slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(booked.status).toBe(201);
    expect(
      (await request(a).get("/api/chat/unread").set(forwarded).set("Cookie", ka.cookie)).status,
    ).not.toBe(429);
    expect((await request(a).get(gridPath()).set(forwarded)).status).toBe(200);
  });

  it("realtime-slots TC-F08: hết cửa sổ thì gọi lại được", async () => {
    // Bộ đếm lưới cửa sổ ngắn để kiểm hết hạn
    const shortGrid = createRateLimiter({ windowMs: 400, limit: 2, message: "x" });
    const b = miniApp({
      global: limiter(300),
      grid: shortGrid,
      stream: createSlotsStreamLimiter(60),
      stubGrid: true,
    });
    const agent = request(b);
    const hit = async () => (await agent.get("/api/venues/x/availability?date=2026-12-12")).status;
    expect([await hit(), await hit(), await hit()]).toEqual([200, 200, 429]);
    await sleep(500);
    expect(await hit()).toBe(200);
  });

  it("realtime-slots TC-F07: NODE_ENV=test nới hạn mức như các limiter khác", () => {
    expect(SLOTS_GRID_LIMIT.limit).toBeGreaterThanOrEqual(2000);
    expect(SLOTS_STREAM_LIMIT.limit).toBeGreaterThanOrEqual(100);
  });

  it("realtime-slots TB: hai địa chỉ IPv6 cùng /48 (khác /56) dùng chung một bộ đếm lưới", async () => {
    const a = miniApp({
      global: limiter(300),
      grid: createSlotsGridLimiter(1),
      stream: createSlotsStreamLimiter(60),
      stubGrid: true,
    });
    const hit = (ip: string) =>
      request(a).get("/api/venues/x/availability?date=2026-12-12").set("X-Forwarded-For", ip);
    expect((await hit("2001:db8:1:100::1")).status).toBe(200);
    expect((await hit("2001:db8:1:200::9")).status).toBe(429);
    expect((await hit("2001:db8:2:100::1")).status).toBe(200);
  });

  // Trước đây test bắn 160 request thật vào route lưới và đòi có 503: trên máy CI nhanh, request xong
  // trước khi đủ 100 cái cùng chạy nên test chập chờn. Tách thành: (1) cổng giữ request bằng promise
  // do test điều khiển → đúng số 503, chắc chắn; (2) route thật có gắn cổng và trả hết chỗ.
  it("realtime-slots TB: quá trần request đang chạy thì 503 SERVER_BUSY, xong thì trả hết chỗ", async () => {
    const gate = createInflightGate(3);
    let releaseAll = () => {};
    const held = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });
    const a = express();
    a.get("/held", gate, async (_req, res) => {
      await held;
      res.json({ ok: true });
    });
    a.use(errorHandler);
    const pending = Array.from({ length: 5 }, () =>
      request(a)
        .get("/held")
        .then((r) => r),
    );
    await vi.waitFor(() => expect(gate.inflight()).toBe(3));
    releaseAll();
    const results = await Promise.all(pending);
    const busy = results.filter((r) => r.status === 503);
    expect(busy).toHaveLength(2);
    expect(
      busy.every((r) => (r.body as { error?: { code: string } }).error?.code === "SERVER_BUSY"),
    ).toBe(true);
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(gate.inflight()).toBe(0);
  });

  it("realtime-slots TB: route lưới thật đi qua cổng toàn tiến trình và trả hết chỗ", async () => {
    const { server, url } = await startServer();
    servers.push(server);
    const tomorrow = vietnamDateString(new Date(Date.now() + 86_400_000)); // giờ thật, trong 14 ngày
    const target = `${url}/api/venues/${w.venueA.slug}/availability?date=${tomorrow}`;
    const results = await Promise.all(Array.from({ length: 20 }, () => fetch(target)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(availabilityGate.inflight()).toBe(0);
  });
});

import type { Server } from "node:http";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { publicHub } from "../../lib/realtime/public-hub";
import { errorHandler } from "../../middlewares/errorHandler";
import { postCancel, REASON } from "../../../test/adminBookingFixtures";
import { postBookingBody, rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase, createUser } from "../../../test/db";
import { putDay, r } from "../../../test/pricingFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import {
  D,
  SLOTS_NOW,
  type SlotsWorld,
  hubIdle,
  listen,
  newCustomer,
  slotBody,
  slotsData,
  slotsWorld,
  sleep,
  startExpress,
  streamPath,
  vexpect,
  wipeWorldBookings,
} from "../../../test/slotsFixtures";
import {
  type StreamHandle,
  openStream,
  openStreamAt,
  startServer,
  stopServer,
} from "../../../test/sse";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createVenue,
  uid,
} from "../../../test/venueFixtures";
import { publicVenueRouter } from "./browse.routes";
import { createSlotsStreamLimiter, withSlotsIpLimit } from "./slots.rateLimit";

// realtime-slots: luồng SSE công khai GET /api/venues/:slug/availability/stream (TC-E01..E22,
// TC-G01..G06). app.listen(0) thật + fetch; không cookie.

let w: SlotsWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];
const A = () => w.venueA.slug;
const open = async (slug: string, headers: Record<string, string> = {}, query = "") => {
  const s = await openStreamAt(url, streamPath(slug), undefined, headers, query);
  opened.push(s);
  return s;
};
const errorCode = async (s: StreamHandle) =>
  ((await s.json()) as { error: { code: string } }).error.code;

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
  vi.restoreAllMocks();
  for (const s of opened.splice(0)) s.close();
  publicHub.shutdown();
  publicHub.resetOptions();
  hub.shutdown();
  hub.resetOptions();
  await hubIdle();
  await vexpect(() => hub.size() === 0);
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

describe("realtime-slots luồng công khai: kết nối", () => {
  it("realtime-slots TC-E01: header SSE, không cookie, không nén", async () => {
    const s = await open(A(), { "Accept-Encoding": "gzip" });
    expect(s.status).toBe(200);
    expect(s.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(s.headers.get("cache-control")).toBe("no-store, no-transform");
    expect(s.headers.get("x-accel-buffering")).toBe("no");
    expect(s.headers.get("content-encoding")).toBeNull();
  });

  it("realtime-slots TC-E02, TC-E17: retry → ready {} → ': open' sau ~250 ms; bỏ qua Last-Event-ID và query", async () => {
    vi.useRealTimers(); // đo thời gian thật
    const s = await open(A(), { "Last-Event-ID": "5" }, "?x=1&date=2026-12-12");
    expect(s.status).toBe(200);
    const ready = await s.waitFor((e) => e.event === "ready");
    expect(s.raw()).toMatch(/^retry: 2000\n\nevent: ready\ndata: \{\}\n\n/);
    await vexpect(() => s.raw().includes(": open\n\n"));
    const delta = Date.now() - ready.at;
    expect(delta).toBeGreaterThanOrEqual(150);
    expect(delta).toBeLessThanOrEqual(600);
    expect(s.raw()).not.toContain("id:");
    expect(s.raw()).not.toContain("event: slots");
  });

  it("realtime-slots TC-E03: có ': ping', rồi rotate {} và máy chủ đóng luồng", async () => {
    publicHub.configure({ heartbeatMs: 50, rotateMs: 400, rotateJitterMs: 0 });
    const s = await open(A());
    await vexpect(() => s.comments.includes(": ping"));
    const rotate = await s.waitFor((e) => e.event === "rotate");
    expect(rotate.data).toEqual({});
    await s.waitEnd();
    expect(publicHub.size()).toBe(0);
  });

  it("realtime-slots TC-E05: slug sai thì 400 BAD_REQUEST, no-store, không mở luồng", async () => {
    for (const slug of ["a%20b", "A_B", "a".repeat(300), "%00"]) {
      const s = await open(slug);
      expect(s.status).toBe(400);
      expect(s.headers.get("cache-control")).toBe("no-store");
      expect(await errorCode(s)).toBe("BAD_REQUEST");
    }
    expect(publicHub.size()).toBe(0);
  });

  it("realtime-slots TC-E06: cụm không có / ngừng thì 404 VENUE_NOT_FOUND, cùng body với API lưới", async () => {
    for (const slug of ["qa-khong-ton-tai", w.venueN.slug]) {
      const s = await open(slug);
      expect(s.status).toBe(404);
      const body = await s.json();
      const grid = await request(app).get(`/api/venues/${slug}/availability?date=${D}`);
      expect(grid.status).toBe(404);
      expect(body).toEqual(grid.body);
      expect((body as { error: { code: string } }).error.code).toBe("VENUE_NOT_FOUND");
    }
    expect(publicHub.size()).toBe(0);
  });

  it("realtime-slots TC-E07: HEAD thì 405, không mở luồng", async () => {
    const s = await openStreamAt(url, streamPath(A()), undefined, {}, "", "HEAD");
    opened.push(s);
    expect(s.status).toBe(405);
    expect(s.headers.get("allow")).toBe("GET");
    expect(publicHub.size()).toBe(0);
  });

  it("realtime-slots TC-E22: slug viết hoa theo quy tắc của API lưới; dấu / cuối được chấp nhận, không 500", async () => {
    const upper = A().toUpperCase();
    const s = await open(upper);
    const grid = await request(app).get(`/api/venues/${upper}/availability?date=${D}`);
    expect(s.status).toBe(grid.status);
    const slash = await openStreamAt(url, `${streamPath(A())}/`);
    opened.push(slash);
    expect(slash.status).toBe(200);
  });

  it("realtime-slots TC-E18: cookie đúng / sai / hết hạn / phiên cũ đều như không cookie, không đọc bảng users", async () => {
    const ka = await newCustomer();
    const old = await newCustomer();
    await prisma.user.update({
      where: { id: old.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const findUnique = vi.spyOn(prisma.user, "findUnique");
    const findFirst = vi.spyOn(prisma.user, "findFirst");
    const raw = vi.spyOn(prisma, "$queryRaw");
    for (const cookie of [ka.cookie, "access_token=hong.hong.hong", old.cookie, undefined]) {
      const s = await openStreamAt(url, streamPath(A()), cookie);
      opened.push(s);
      expect(s.status).toBe(200);
    }
    expect(findUnique).not.toHaveBeenCalled();
    expect(findFirst).not.toHaveBeenCalled();
    expect(raw).not.toHaveBeenCalled();
    expect(Object.keys(publicHub.options())).not.toContain("userId");
  });
});

describe("realtime-slots luồng công khai: trần và song song", () => {
  it("realtime-slots TC-E09: đủ trần tổng thì 503 SERVER_BUSY, đóng một luồng thì mở lại được", async () => {
    publicHub.configure({ maxTotal: 3 });
    const three = [await open(A()), await open(A()), await open(A())];
    expect(three.map((s) => s.status)).toEqual([200, 200, 200]);
    const full = await open(A());
    expect(full.status).toBe(503);
    expect(await errorCode(full)).toBe("SERVER_BUSY");
    three[0]?.close();
    await vexpect(() => publicHub.size() === 2);
    expect((await open(A())).status).toBe(200);
  });

  it("realtime-slots TC-E10: 10 luồng / IP, luồng 11 bị từ chối, IP khác vẫn được nhận", async () => {
    for (let i = 0; i < 10; i++) expect((await open(A())).status).toBe(200);
    const eleventh = await open(A());
    expect(eleventh.status).toBe(503);
    expect(await errorCode(eleventh)).toBe("SERVER_BUSY");
    expect(publicHub.canAdmit("ip-khac")).toBe(true);
    expect(publicHub.size()).toBe(10);
  });

  it("realtime-slots TC-E11: đang tắt thì 503 SERVER_BUSY", async () => {
    publicHub.shutdown();
    const s = await open(A());
    expect(s.status).toBe(503);
    expect(await errorCode(s)).toBe("SERVER_BUSY");
  });

  it("realtime-slots TC-E12: 30 request song song với trần 5 thì đúng 5 luồng, 25 × 503", async () => {
    publicHub.configure({ maxTotal: 5, maxPerIp: 100 });
    const results = await Promise.all(Array.from({ length: 30 }, () => open(A())));
    const statuses = results.map((s) => s.status);
    expect(statuses.filter((x) => x === 200)).toHaveLength(5);
    expect(statuses.filter((x) => x === 503)).toHaveLength(25);
    expect(publicHub.size()).toBe(5);
  });

  it("realtime-slots TC-E13: hub đầy thì 503 với 0 truy vấn; luồng được nhận tốn đúng 1 truy vấn", async () => {
    publicHub.configure({ maxTotal: 1 });
    const spy = vi.spyOn(prisma.venue, "findFirst");
    expect((await open(A())).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await open(A())).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("realtime-slots TC-E14: client ngắt giữa lúc tra cụm thì không thêm vào hub, không rò luồng", async () => {
    const orig = prisma.venue.findFirst.bind(prisma.venue);
    const spy = vi
      .spyOn(prisma.venue, "findFirst")
      .mockImplementation(((args: object) => sleep(300).then(() => orig(args as never))) as never);
    const controller = new AbortController();
    const pending = fetch(`${url}${streamPath(A())}`, { signal: controller.signal }).catch(
      () => undefined,
    );
    await vexpect(() => spy.mock.calls.length === 1);
    controller.abort();
    await pending;
    await sleep(500);
    expect(publicHub.size()).toBe(0);
    expect(publicHub.topicSize(w.venueA.id)).toBe(0);
  });

  it("realtime-slots TC-E15: mở rồi ngắt thì trả chỗ kênh, trả chỗ IP, xoá timer", async () => {
    publicHub.configure({ maxPerIp: 1 });
    const s = await open(A());
    expect(s.status).toBe(200);
    await s.waitFor((e) => e.event === "ready");
    expect(publicHub.topicSize(w.venueA.id)).toBe(1);
    expect(publicHub.canAdmit("127.0.0.1")).toBeDefined();
    s.close();
    await vexpect(() => publicHub.size() === 0);
    expect(publicHub.topicSize(w.venueA.id)).toBe(0);
    expect((await open(A())).status).toBe(200); // IP đã được trả chỗ
  });

  it("realtime-slots TC-E08: vượt slotsStreamLimiter thì 429 TOO_MANY_REQUESTS, không mở luồng", async () => {
    const mini = express();
    mini.use(
      "/api",
      withSlotsIpLimit((_req, _res, next) => next(), undefined, createSlotsStreamLimiter(3)),
    );
    mini.use("/api/venues", publicVenueRouter);
    mini.use(errorHandler);
    const { server: miniServer, url: miniUrl } = await startExpress(mini);
    try {
      for (let i = 0; i < 3; i++) {
        const s = await openStreamAt(miniUrl, streamPath(A()));
        opened.push(s);
        expect(s.status).toBe(200);
      }
      const over = await openStreamAt(miniUrl, streamPath(A()));
      opened.push(over);
      expect(over.status).toBe(429);
      expect(await errorCode(over)).toBe("TOO_MANY_REQUESTS");
      expect(over.headers.get("cache-control")).toBe("no-store");
      expect(publicHub.size()).toBe(3);
    } finally {
      for (const s of opened.splice(0)) s.close();
      await stopServer(miniServer);
    }
  });

  it("realtime-slots TC-E21: tắt giống server.ts: cả hai hub gửi rotate trước server.close, đóng dưới 2 giây", async () => {
    const own = await startServer();
    try {
      const pubStreams = [] as StreamHandle[];
      for (let i = 0; i < 3; i++) {
        const s = await openStreamAt(own.url, streamPath(A()));
        pubStreams.push(s);
        await s.waitFor((e) => e.event === "ready");
      }
      const ka = await newCustomer();
      const staff = await createUser({ role: Role.STAFF });
      const chat = [
        await openStream(own.url, ka.cookie),
        await openStream(own.url, await cookieFor({ id: staff.id, role: "STAFF" })),
      ];
      for (const s of chat) await s.waitFor((e) => e.event === "ready");
      const t0 = Date.now();
      hub.shutdown();
      publicHub.shutdown();
      await new Promise<void>((resolve) => own.server.close(() => resolve()));
      expect(Date.now() - t0).toBeLessThan(2000);
      for (const s of [...pubStreams, ...chat]) {
        await s.waitEnd();
        expect(s.events.at(-1)?.event).toBe("rotate");
      }
    } finally {
      own.server.closeAllConnections();
    }
  });
});

describe("realtime-slots luồng công khai: dedupe theo tab (bugfix 2026-12-04)", () => {
  const TAB1 = "11111111-1111-4111-8111-111111111111";
  const TAB2 = "22222222-2222-4222-8222-222222222222";

  it("realtime-slots TC-E24: 11 lần mở cùng tab, không đóng socket: đều 200, hub chỉ giữ 1 luồng của cặp (IP, tab)", async () => {
    const all: StreamHandle[] = [];
    for (let i = 0; i < 11; i++) {
      const s = await open(A(), {}, `?tab=${TAB1}`);
      expect(s.status).toBe(200);
      all.push(s);
    }
    expect(publicHub.size()).toBe(1);
    expect(publicHub.topicSize(w.venueA.id)).toBe(1);
    // Luồng cũ bị server đóng im lặng, luồng cuối còn sống
    await all[0]?.waitEnd();
    expect(all[0]?.events.some((e) => e.event === "rotate")).toBe(false);
    expect(all[10]?.events.some((e) => e.event === "ready")).toBe(true);
  });

  it("realtime-slots TC-E25: IP đã đủ 10 luồng vẫn mở được luồng thay thế cùng tab; tab mới thì 503", async () => {
    const mine = await open(A(), {}, `?tab=${TAB1}`);
    expect(mine.status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await open(A())).status).toBe(200);
    expect(publicHub.size()).toBe(10);
    const again = await open(A(), {}, `?tab=${TAB1}`);
    expect(again.status).toBe(200);
    expect(publicHub.size()).toBe(10);
    await mine.waitEnd();
    expect((await open(A(), {}, `?tab=${TAB2}`)).status).toBe(503);
    expect((await open(A())).status).toBe(503);
  });

  it("realtime-slots TC-E26: cùng tab nhưng IP khác (x-client-ip kèm khoá nội bộ) không đá nhau", async () => {
    // `env` là đối tượng đã parse, kiểu chỉ đọc; clientKey đọc env.INTERNAL_API_KEY mỗi lần gọi nên test
    // bật khoá nội bộ tạm thời (khôi phục ở finally) để giả lập hai IP qua x-client-ip.
    const mutableEnv = env as { INTERNAL_API_KEY?: string | undefined };
    const previous = mutableEnv.INTERNAL_API_KEY;
    mutableEnv.INTERNAL_API_KEY = "khoa-noi-bo-test";
    try {
      const as = (ip: string) => ({ "x-internal-key": "khoa-noi-bo-test", "x-client-ip": ip });
      const a = await open(A(), as("203.0.113.1"), `?tab=${TAB1}`);
      const b = await open(A(), as("203.0.113.2"), `?tab=${TAB1}`);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      await sleep(200);
      expect(publicHub.size()).toBe(2);
      expect(a.events.some((e) => e.event === "ready")).toBe(true);
    } finally {
      mutableEnv.INTERNAL_API_KEY = previous;
    }
  });

  it("realtime-slots TC-E27: không có tab giữ hành vi cũ: 10 luồng, luồng 11 bị 503, không ai bị đá", async () => {
    const all: StreamHandle[] = [];
    for (let i = 0; i < 10; i++) all.push(await open(A()));
    expect((await open(A())).status).toBe(503);
    expect(publicHub.size()).toBe(10);
    await sleep(100);
    expect(all.every((s) => s.events.every((e) => e.event !== "rotate"))).toBe(true);
  });

  it("realtime-slots TC-E28: tab sai định dạng (chữ hoa, không phải v4, rỗng, lặp) bị bỏ qua như không có tab, vẫn 200 và không dedupe", async () => {
    const bad = [
      TAB1.toUpperCase(),
      "11111111-1111-1111-8111-111111111111",
      "abc",
      "",
      `${TAB1}&tab=${TAB2}`,
    ];
    for (const t of bad) expect((await open(A(), {}, `?tab=${t}`)).status).toBe(200);
    expect(publicHub.size()).toBe(bad.length);
    // Hai lần mở cùng tab sai không đá nhau
    expect((await open(A(), {}, "?tab=abc")).status).toBe(200);
    expect(publicHub.size()).toBe(bad.length + 1);
  });

  it("realtime-slots TC-E29: luồng bị đá trả chỗ đúng; đóng socket muộn của luồng cũ không làm mất chỗ luồng mới", async () => {
    publicHub.configure({ maxPerIp: 1 });
    const first = await open(A(), {}, `?tab=${TAB1}`);
    await first.waitFor((e) => e.event === "ready");
    const second = await open(A(), {}, `?tab=${TAB1}`);
    expect(second.status).toBe(200);
    await first.waitEnd();
    first.close();
    await sleep(200);
    expect(publicHub.size()).toBe(1);
    // Hành vi: mở lại cùng tab vẫn 200 và vẫn chỉ 1 luồng (khoá tab chưa bị socket cũ xoá nhầm)
    const third = await open(A(), {}, `?tab=${TAB1}`);
    expect(third.status).toBe(200);
    expect(publicHub.size()).toBe(1);
    third.close();
    await vexpect(() => publicHub.size() === 0);
    expect((await open(A())).status).toBe(200);
  });
});

describe("realtime-slots luồng công khai: sự kiện và riêng tư", () => {
  it("realtime-slots TC-E16: đổi slug cụm, luồng mở theo slug cũ vẫn nhận (kênh theo id cụm)", async () => {
    const venue = await createVenue();
    await createCourt(venue.id, w.pickleball.id);
    const s = await listen(url, venue.slug, opened);
    const res = await request(app)
      .put(`/api/admin/venues/${venue.id}`)
      .set("Cookie", w.adminCookie)
      .send({
        name: venue.name,
        slug: `qa-${uid()}`,
        address: venue.address,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
      });
    expect(res.status).toBe(200);
    await vexpect(() => slotsData(s).length === 1);
    expect(slotsData(s)).toEqual(['{"scope":"venue"}']);
  });

  it("realtime-slots TC-E19, TC-E20, TC-G02, TC-G03: mọi khung đúng dạng cho phép; cụm khác không nhận; không phân biệt đặt / huỷ", async () => {
    const ka = await newCustomer("Nguyễn Văn Bí Mật");
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, w.venueB.slug, opened);
    const booked = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(booked.status).toBe(201);
    await sleep(300);
    expect((await postCancel(w.adminCookie, booked.body.data.id, { reason: REASON })).status).toBe(
      200,
    );
    await sleep(300);
    const series = await postRecurring(ka.cookie, seriesBody(w.a2.id, D, "18:00", 60, 8));
    expect(series.status).toBe(201);
    await sleep(300);
    expect((await putDay(w.adminCookie, w.a1.id, 1, [r("08:00", "22:00", 120_000)])).status).toBe(
      200,
    );
    await sleep(300);
    expect(
      (
        await request(app)
          .patch(`/api/admin/courts/${w.a2.id}/status`)
          .set("Cookie", w.adminCookie)
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    await request(app)
      .patch(`/api/admin/courts/${w.a2.id}/status`)
      .set("Cookie", w.adminCookie)
      .send({ isActive: true });
    await vexpect(() => slotsData(onA).length === 6);
    const data = slotsData(onA);
    const allowed = [
      /^\{"scope":"venue"\}$/,
      /^\{"scope":"dates","dates":\["\d{4}-\d{2}-\d{2}"(,"\d{4}-\d{2}-\d{2}")*\]\}$/,
    ];
    for (const d of data)
      expect(
        allowed.some((re) => re.test(d)),
        d,
      ).toBe(true);
    // Đặt, huỷ cùng đơn: cùng dạng và cùng nội dung; chuỗi chỉ có ngày trong 14 ngày
    expect(data[0]).toBe(data[1]);
    expect(data[2]).toBe('{"scope":"dates","dates":["2026-12-12","2026-12-19"]}');
    expect(data.slice(3)).toEqual(Array(3).fill('{"scope":"venue"}'));
    expect(onA.raw()).not.toMatch(/\nid: /);
    expect(onB.raw()).not.toContain("event: slots");
  });

  it("realtime-slots TC-G01: toàn bộ byte luồng không chứa dữ liệu cá nhân hay chi tiết đơn", async () => {
    const ka = await newCustomer("Trần Thị Riêng Tư");
    await prisma.user.update({ where: { id: ka.user.id }, data: { phone: "0912345678" } });
    const onA = await listen(url, A(), opened);
    const res = await postBookingBody(ka.cookie, {
      ...slotBody(w.a1.id, D, "18:00", "19:00"),
      note: "ghi chú nhạy cảm",
    });
    expect(res.status).toBe(201);
    await vexpect(() => slotsData(onA).length === 1);
    await sleep(200);
    const all = onA.raw();
    for (const secret of [
      "Trần Thị Riêng Tư",
      ka.user.email,
      "0912345678",
      "ghi chú nhạy cảm",
      String(res.body.data.id),
      "totalPrice",
      "100000",
      "courtId",
      "18:00",
      "T11:00",
      w.a1.name,
      "CONFIRMED",
    ]) {
      expect(all, secret).not.toContain(secret);
    }
    expect(slotsData(onA)).toEqual(['{"scope":"dates","dates":["2026-12-12"]}']);
  });

  it("realtime-slots TC-G04, TC-G05: luồng công khai không nhận tin chat; luồng chat không nhận khung slots", async () => {
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const chat = await openStream(url, ka.cookie);
    opened.push(chat);
    await chat.waitFor((e) => e.event === "ready");
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(201);
    await vexpect(() => slotsData(onA).length === 1);
    // Sự kiện chat do hub chat phát: không tới hub công khai
    hub.send([ka.user.id], { event: "message", id: 1, data: { text: "xin chào" } });
    await chat.waitFor((e) => e.event === "message");
    await sleep(200);
    expect(onA.raw()).not.toMatch(/event: (message|typing|read|conversation)\n/);
    expect(chat.raw()).not.toContain("event: slots");
  });

  it("realtime-slots TC-G06: mở / đóng luồng và phát không log IP hay slug", async () => {
    const warn = vi.spyOn(logger, "warn");
    const info = vi.spyOn(logger, "info");
    const debug = vi.spyOn(logger, "debug");
    const ka = await newCustomer();
    const s = await listen(url, A(), opened);
    await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    await vexpect(() => slotsData(s).length === 1);
    s.close();
    await vexpect(() => publicHub.size() === 0);
    // Log truy cập của pino-http là hành vi cũ (có URL); chỉ kiểm phần log của chính luồng này
    const lines = [...warn.mock.calls, ...info.mock.calls, ...debug.mock.calls]
      .map((c) => c.filter((a): a is string => typeof a === "string"))
      .flat();
    const logged = lines.filter((l) => l.includes("[slots]")).join("; ");
    expect(warn).not.toHaveBeenCalled();
    expect(logged).not.toContain(A());
    expect(logged).not.toContain("127.0.0.1");
  });
});

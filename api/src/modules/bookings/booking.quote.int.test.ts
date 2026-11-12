import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import {
  D14,
  NOW,
  TODAY,
  TOMORROW,
  bookingBody,
  clusterA,
  clusterH,
  clusterN,
  countBookings,
  createCustomer,
  getQuote,
  postBookingBody,
  rule,
  seedUpcoming,
  singleCourtVenue,
  slot,
  vnInstant,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { deferred } from "../../../test/pricingFixtures";
import { cleanupVenueData, createBookingRow } from "../../../test/venueFixtures";
import { BOOKING_LIMIT, bookingRateKey } from "./booking.rateLimit";
import { createBookingRouter } from "./booking.routes";

// GET /api/bookings/quote (test-cases booking mục 7: TC-080..TC-086, TC-051): công khai, không
// khoá, không kiểm trùng; cùng kiểm tra 2–7 và cùng hàm tính giá với POST. Cần MySQL test.

type Query = Record<string, string | number>;
const DATA_KEYS = ["breakdown", "courtId", "durationMinutes", "endAt", "startAt", "totalPrice"];

const q = (courtId: number | string, date: string, start: string, minutes = 60): Query => ({
  courtId,
  ...slot(date, start, minutes),
});

let a: Awaited<ReturnType<typeof clusterA>>;
let n: Awaited<ReturnType<typeof clusterN>>;
let h: Awaited<ReturnType<typeof clusterH>>;
let ka = "";
let staff = "";
let admin = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  a = await clusterA();
  n = await clusterN();
  h = await clusterH();
  ka = (await createCustomer()).cookie;
  staff = (await createCustomer({ role: Role.STAFF })).cookie;
  admin = (await createCustomer({ role: Role.ADMIN })).cookie;
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("Báo giá thành công", () => {
  it("TC-080: không cookie, khách, NV, QL → 200 giống nhau, no-store, chi tiết 2 khung", async () => {
    const query = q(a.s1.id, TODAY, "16:00", 120);
    const anon = await getQuote(query);
    expect(anon.status).toBe(200);
    expect(anon.headers["cache-control"]).toBe("no-store");
    expect(anon.headers["set-cookie"]).toBeUndefined();
    expect(Object.keys(anon.body.data).sort()).toEqual(DATA_KEYS);
    expect(anon.body.data).toEqual({
      courtId: a.s1.id,
      startAt: "2026-11-12T09:00:00.000Z",
      endAt: "2026-11-12T11:00:00.000Z",
      durationMinutes: 120,
      totalPrice: "500000",
      breakdown: [
        { start: "16:00", end: "17:00", pricePerHour: "200000", amount: "200000" },
        { start: "17:00", end: "18:00", pricePerHour: "300000", amount: "300000" },
      ],
    });
    for (const cookie of [ka, staff, admin]) {
      const res = await getQuote(query, cookie);
      expect(res.status).toBe(200);
      expect(res.body).toEqual(anon.body);
    }
  });

  it("TC-081: chi tiết theo khung, Σ amount = totalPrice, mọi số là chuỗi số nguyên", async () => {
    const same = await singleCourtVenue({
      rules: [rule("06:00", "12:00", 200_000), rule("12:00", "23:00", 200_000)],
    });
    type Item = { start: string; end: string; pricePerHour: string; amount: string };
    const cases: Array<[Query, Item[]]> = [
      [
        q(a.s1.id, TOMORROW, "16:30", 90),
        [
          { start: "16:30", end: "17:00", pricePerHour: "200000", amount: "100000" },
          { start: "17:00", end: "18:00", pricePerHour: "300000", amount: "300000" },
        ],
      ],
      [
        q(a.s1.id, TOMORROW, "18:00", 90),
        [{ start: "18:00", end: "19:30", pricePerHour: "300000", amount: "450000" }],
      ],
      [
        q(a.cl.id, TOMORROW, "06:00"),
        [{ start: "06:00", end: "07:00", pricePerHour: "80000", amount: "80000" }],
      ],
      [
        q(n.court.id, TOMORROW, "22:00", 120),
        [{ start: "22:00", end: "24:00", pricePerHour: "100000", amount: "200000" }],
      ],
      [
        q(same.court.id, TOMORROW, "11:00", 120),
        [
          { start: "11:00", end: "12:00", pricePerHour: "200000", amount: "200000" },
          { start: "12:00", end: "13:00", pricePerHour: "200000", amount: "200000" },
        ],
      ],
    ];
    for (const [query, breakdown] of cases) {
      const res = await getQuote(query);
      expect(res.status).toBe(200);
      expect(res.body.data.breakdown).toEqual(breakdown);
      const sum = breakdown.reduce((s, x) => s + Number(x.amount), 0);
      expect(res.body.data.totalPrice).toBe(String(sum));
      for (const x of res.body.data.breakdown as Item[]) {
        expect(x.amount).toMatch(/^\d+$/);
        expect(x.pricePerHour).toMatch(/^\d+$/);
      }
    }
  });

  it("TC-086: báo giá rồi đặt với expectedPrice = giá báo → luôn 201 cùng giá", async () => {
    const cases: Array<[number, string, string, number]> = [
      [a.s1.id, TOMORROW, "18:00", 60], // 1 khung, Thứ Sáu
      [a.s1.id, TOMORROW, "16:00", 120], // 2 khung
      [a.s2.id, TOMORROW, "15:00", 240], // 2 khung, 240 phút
      [a.cl.id, TOMORROW, "08:00", 150], // Cầu lông
      [a.s1.id, "2026-11-15", "16:30", 90], // Chủ nhật
      [h.court.id, TOMORROW, "13:00", 180], // sau khoảng hở
    ];
    for (const [courtId, date, start, minutes] of cases) {
      const quote = await getQuote(q(courtId, date, start, minutes));
      expect(quote.status).toBe(200);
      const res = await postBookingBody(
        (await createCustomer()).cookie,
        bookingBody(courtId, date, start, minutes, { expectedPrice: quote.body.data.totalPrice }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data.totalPrice).toBe(quote.body.data.totalPrice);
    }
  });
});

describe("Báo giá – lỗi giống POST (TC-082, TC-084, TC-085)", () => {
  type Case = [string, () => Promise<Query>];
  const off = async (what: "court" | "venue" | "sport") => {
    const x = await singleCourtVenue();
    if (what === "court")
      await prisma.court.update({ where: { id: x.court.id }, data: { isActive: false } });
    if (what === "venue")
      await prisma.venue.update({ where: { id: x.venue.id }, data: { isActive: false } });
    if (what === "sport")
      await prisma.sport.update({ where: { id: x.sport.id }, data: { isActive: false } });
    return x.court.id;
  };
  const cases: Case[] = [
    ["thiếu courtId", async () => slot(TOMORROW, "18:00")],
    [
      "startAt không múi giờ",
      async () => ({ ...q(a.s1.id, TOMORROW, "18:00"), startAt: "2026-11-13T18:00:00" }),
    ],
    [
      "18:15",
      async () => ({
        courtId: a.s1.id,
        startAt: vnInstant(TOMORROW, "18:15").toISOString(),
        endAt: vnInstant(TOMORROW, "19:15").toISOString(),
      }),
    ],
    ["courtId=abc", async () => ({ ...q(a.s1.id, TOMORROW, "18:00"), courtId: "abc" })],
    [
      "endAt ≤ startAt",
      async () => ({
        ...q(a.s1.id, TOMORROW, "18:00"),
        endAt: vnInstant(TOMORROW, "18:00").toISOString(),
      }),
    ],
    ["30 phút", async () => q(a.s1.id, TOMORROW, "18:00", 30)],
    ["270 phút", async () => q(a.s1.id, TOMORROW, "16:00", 270)],
    ["hôm qua", async () => q(a.s1.id, "2026-11-11", "18:00")],
    ["+14", async () => q(a.s1.id, D14, "18:00")],
    ["sân không tồn tại", async () => q(2147483647, TOMORROW, "18:00")],
    ["sân ngừng", async () => q(await off("court"), TOMORROW, "18:00")],
    ["cụm ngừng", async () => q(await off("venue"), TOMORROW, "18:00")],
    ["môn ngừng", async () => q(await off("sport"), TOMORROW, "18:00")],
    ["A 22:30–23:30", async () => q(a.s1.id, TOMORROW, "22:30")],
    ["N 23:30–00:30", async () => q(n.court.id, TOMORROW, "23:30")],
    ["H1 11:00–12:00", async () => q(h.court.id, TOMORROW, "11:00")],
  ];

  it.each(cases)("TC-082: %s → Q và P cùng status, code, message", async (_n, build) => {
    const query = await build();
    const quote = await getQuote(query);
    const post = await postBookingBody((await createCustomer()).cookie, query);
    expect(quote.status).toBeGreaterThanOrEqual(400);
    expect(quote.status).toBeLessThan(500);
    expect(quote.headers["cache-control"]).toBe("no-store");
    expect([quote.status, quote.body.error.code, quote.body.error.message]).toEqual([
      post.status,
      post.body.error.code,
      post.body.error.message,
    ]);
  });

  it("TC-082: đối chiếu mã lỗi cụ thể", async () => {
    const codes = [];
    for (const [, build] of cases) codes.push((await getQuote(await build())).body.error.code);
    expect(codes).toEqual([
      "BAD_REQUEST",
      "BAD_REQUEST",
      "BAD_REQUEST",
      "BAD_REQUEST",
      "BAD_REQUEST",
      "INVALID_DURATION",
      "INVALID_DURATION",
      "PAST_TIME",
      "OUT_OF_BOOKING_WINDOW",
      "NOT_FOUND",
      "COURT_UNAVAILABLE",
      "COURT_UNAVAILABLE",
      "COURT_UNAVAILABLE",
      "OUTSIDE_OPENING_HOURS",
      "OUTSIDE_OPENING_HOURS",
      "NO_PRICE_RULE",
    ]);
  });

  it("TC-084: thứ tự – hôm qua + sân không có; sân ngừng + ngoài giờ; ngoài giờ + hở giá", async () => {
    expect((await getQuote(q(2147483647, "2026-11-11", "18:00"))).body.error.code).toBe(
      "PAST_TIME",
    );
    const offId = await off("court");
    expect((await getQuote(q(offId, TOMORROW, "22:30"))).body.error.code).toBe("COURT_UNAVAILABLE");
    const gap = await singleCourtVenue({ rules: [rule("06:00", "11:00", 100_000)] });
    expect((await getQuote(q(gap.court.id, TOMORROW, "22:30"))).body.error.code).toBe(
      "OUTSIDE_OPENING_HOURS",
    );
  });

  it("TC-085: POST /quote không tạo đơn; GET không cookie 200; courtId dạng mảng → 400", async () => {
    const before = await prisma.booking.count();
    const postQuote = await request(app)
      .post("/api/bookings/quote")
      .send(q(a.s1.id, TOMORROW, "18:00"));
    expect([401, 404]).toContain(postQuote.status);
    const withCookie = await request(app)
      .post("/api/bookings/quote")
      .set("Cookie", ka)
      .send(q(a.s1.id, TOMORROW, "18:00"));
    expect([401, 404]).toContain(withCookie.status);
    expect(await prisma.booking.count()).toBe(before);
    expect((await getQuote(q(a.s1.id, TOMORROW, "18:00"))).status).toBe(200);
    const s = slot(TOMORROW, "18:00");
    const arr = await request(app).get(
      `/api/bookings/quote?courtId=${a.s1.id}&courtId=${a.s2.id}&startAt=${encodeURIComponent(s.startAt)}&endAt=${encodeURIComponent(s.endAt)}`,
    );
    expect(arr.status).toBe(400);
    expect(arr.body.error.code).toBe("BAD_REQUEST");
  });
});

describe("Báo giá không khoá, không kiểm trùng / giới hạn / giá kỳ vọng (TC-083)", () => {
  it("khung đã có đơn, khách đủ 10 đơn, có expectedPrice, sân đang bị khoá → đều 200", async () => {
    const x = await singleCourtVenue();
    const kb = await createCustomer();
    await createBookingRow({
      userId: kb.user.id,
      courtId: x.court.id,
      startAt: vnInstant(TOMORROW, "18:00"),
      endAt: vnInstant(TOMORROW, "19:00"),
    });
    const full = await createCustomer();
    await seedUpcoming(full.user.id, 10);
    const before = await prisma.booking.count();

    const query = q(x.court.id, TOMORROW, "18:00");
    expect((await getQuote(query)).status).toBe(200);
    expect((await getQuote(query, full.cookie)).status).toBe(200);
    expect((await getQuote({ ...query, expectedPrice: "1" })).status).toBe(200);

    const held = deferred();
    const release = deferred();
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${x.court.id} FOR UPDATE`;
        held.resolve();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await held.promise;
    try {
      const started = performance.now();
      const res = await getQuote(query);
      expect(res.status).toBe(200);
      expect(performance.now() - started).toBeLessThan(1_000);
    } finally {
      release.resolve();
      await holder;
    }
    expect(await prisma.booking.count()).toBe(before);
    expect(await countBookings({ courtId: x.court.id })).toBe(1);
  });
});

describe("Báo giá không đi qua bookingLimiter (TC-051)", () => {
  it("25 lần báo giá rồi đặt với limiter 3 → vẫn 201", async () => {
    const limited = express();
    limited.use(express.json());
    limited.use(cookieParser());
    limited.use(
      "/api/bookings",
      createBookingRouter(
        createRateLimiter({ ...BOOKING_LIMIT, limit: 3, keyGenerator: bookingRateKey }),
      ),
    );
    limited.use(notFoundHandler);
    limited.use(errorHandler);
    const x = await singleCourtVenue();
    const kc = await createCustomer();
    for (let i = 0; i < 25; i++) {
      const res = await request(limited)
        .get("/api/bookings/quote")
        .set("Cookie", kc.cookie)
        .query(q(x.court.id, TOMORROW, "18:00"));
      expect(res.status).toBe(200);
    }
    const res = await request(limited)
      .post("/api/bookings")
      .set("Cookie", kc.cookie)
      .send(bookingBody(x.court.id, TOMORROW, "18:00"));
    expect(res.status).toBe(201);
  });
});

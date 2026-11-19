import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { clusterA, createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { hold } from "../../../test/lockFixtures";
import {
  NOW,
  S8_DATES,
  type World,
  countAll,
  getPreview,
  mkBooking,
  recurringWorld,
  s8,
  seriesBody,
  vn,
} from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { bookingRateKey } from "../bookings/booking.rateLimit";
import { createRecurringPreviewLimiter } from "./recurring.rateLimit";
import { createRecurringRouter } from "./recurring.routes";

// recurring TC-001..TC-009: GET /api/recurring-bookings/preview (design 2.3). Cần MySQL test.
// "Bây giờ" = 18:00 Chủ Nhật 15/11/2026 giờ VN (chỉ giả Date).

let W: World;
let ka: Awaited<ReturnType<typeof createCustomer>>;
let kb: Awaited<ReturnType<typeof createCustomer>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  W = await recurringWorld();
  ka = await createCustomer();
  kb = await createCustomer();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Query của S8 dạng chuỗi (như trình duyệt gửi)
const q = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v)]));

const fieldsOf = (res: request.Response): string[] =>
  (res.body.error?.details ?? []).map((d: { field: string }) => d.field);

describe("1. Xem trước", () => {
  it("TC-001: S8 → 200, 8 buổi AVAILABLE, giá 450000, tổng 3600000 (chuỗi), no-store", async () => {
    const res = await getPreview(ka.cookie, q(s8(W.s1.id)));
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    const { sessions, ...rest } = res.body.data;
    expect(rest).toEqual({
      courtId: W.s1.id,
      weeks: 8,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      startDate: "2026-11-17",
      endDate: "2027-01-05",
      durationMinutes: 90,
      pricePerSession: "450000",
      totalPrice: "3600000",
      breakdown: [{ start: "18:00", end: "19:30", pricePerHour: "300000", amount: "450000" }],
      conflictCount: 0,
      conflictDates: [],
    });
    expect(sessions).toEqual(
      S8_DATES.map((date, i) => ({
        index: i + 1,
        date,
        startAt: `${date}T11:00:00.000Z`,
        endAt: `${date}T12:30:00.000Z`,
        price: "450000",
        availability: "AVAILABLE",
      })),
    );
  });

  it("TC-002: không cookie / cookie hỏng → 401; NV, QL → 403 (vai trò trước validate); no-store", async () => {
    const nv = await createCustomer({ role: Role.STAFF });
    const ql = await createCustomer({ role: Role.ADMIN });
    const query = q(s8(W.s1.id));
    const cases: [string | undefined, Record<string, string>, number][] = [
      [undefined, query, 401],
      ["access_token=hong.hong.hong", query, 401],
      [nv.cookie, query, 403],
      [ql.cookie, query, 403],
      [nv.cookie, { ...query, weeks: "abc" }, 403],
    ];
    for (const [cookie, query2, status] of cases) {
      const res = await getPreview(cookie, query2);
      expect(res.status).toBe(status);
      expect(res.get("Cache-Control")).toBe("no-store");
      if (status === 403) expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("TC-003: weeks sai và slot sai → 400 đúng field; 2, 12, 08 → 200", async () => {
    const base = q(s8(W.s1.id));
    for (const weeks of ["1", "13", "0", "-2", "2.5", "abc", "", "1e1", " 4"]) {
      const res = await getPreview(ka.cookie, { ...base, weeks });
      expect(res.status, weeks).toBe(400);
      expect(res.body.error.details).toContainEqual({
        field: "weeks",
        message: "Số tuần từ 2 đến 12",
      });
    }
    // Mảng ?weeks=4&weeks=5 và thiếu weeks
    const arr = await request(app)
      .get(
        `/api/recurring-bookings/preview?courtId=${W.s1.id}&startAt=${base["startAt"]}&endAt=${base["endAt"]}&weeks=4&weeks=5`,
      )
      .set("Cookie", ka.cookie);
    expect(arr.status).toBe(400);
    expect(fieldsOf(arr)).toContain("weeks");
    const { weeks: _w, ...noWeeks } = base;
    expect(fieldsOf(await getPreview(ka.cookie, noWeeks))).toContain("weeks");

    for (const [weeks, n] of [
      ["2", 2],
      ["12", 12],
      ["08", 8],
    ] as const) {
      const res = await getPreview(ka.cookie, { ...base, weeks });
      expect(res.status).toBe(200);
      expect(res.body.data.sessions).toHaveLength(n);
    }

    // Lỗi slot như booking TC-005
    const { courtId: _c, ...noCourt } = base;
    expect(fieldsOf(await getPreview(ka.cookie, noCourt))).toContain("courtId");
    const { startAt: _s, ...noStart } = base;
    expect(fieldsOf(await getPreview(ka.cookie, noStart))).toContain("startAt");
    const { endAt: _e, ...noEnd } = base;
    expect(fieldsOf(await getPreview(ka.cookie, noEnd))).toContain("endAt");
    const bad = [
      { ...base, endAt: base["startAt"] },
      q(seriesBody(W.s1.id, "2026-11-17", "18:10", 80, 8)),
      q(seriesBody(W.s1.id, "2026-11-17", "18:00", 75, 8)),
      { ...base, startAt: "2026-11-17T18:00:00" },
    ];
    for (const query of bad) {
      const res = await getPreview(ka.cookie, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
  });

  it("TC-004: cửa sổ chỉ áp cho ngày bắt đầu; +14 → 422; hôm nay đã qua / = now → PAST_TIME", async () => {
    const plus13 = await getPreview(
      ka.cookie,
      q(seriesBody(W.s1.id, "2026-11-28", "18:00", 90, 12)),
    );
    expect(plus13.status).toBe(200);
    expect(plus13.body.data.sessions[11].date).toBe("2027-02-13");

    const plus14 = await getPreview(
      ka.cookie,
      q(seriesBody(W.s1.id, "2026-11-29", "18:00", 90, 4)),
    );
    expect(plus14.status).toBe(422);
    expect(plus14.body.error).toEqual({
      code: "OUT_OF_BOOKING_WINDOW",
      message: "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới",
    });

    const today = await getPreview(ka.cookie, q(seriesBody(W.s1.id, "2026-11-15", "19:00", 60, 4)));
    expect(today.status).toBe(200);
    expect(today.body.data.dayOfWeek).toBe(0);

    for (const start of ["17:30", "18:00"]) {
      const res = await getPreview(ka.cookie, q(seriesBody(W.s1.id, "2026-11-15", start, 60, 4)));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("PAST_TIME");
    }
  });

  it("TC-005: lỗi cho cả chuỗi – 404, COURT_UNAVAILABLE × 3, OUTSIDE_OPENING_HOURS, NO_PRICE_RULE, INVALID_DURATION", async () => {
    const cases: [Record<string, unknown>, number, string, string?][] = [
      [s8(2147483647), 404, "NOT_FOUND", "Sân không tồn tại"],
      [s8(W.a3.id), 422, "COURT_UNAVAILABLE"],
      [s8(W.x1.id), 422, "COURT_UNAVAILABLE"],
      [s8(W.m1.id), 422, "COURT_UNAVAILABLE"],
      [
        seriesBody(W.s1.id, "2026-11-17", "22:30", 60, 8),
        422,
        "OUTSIDE_OPENING_HOURS",
        "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 23:00)",
      ],
      [s8(W.g1.id), 422, "NO_PRICE_RULE"],
      [seriesBody(W.s1.id, "2026-11-17", "18:00", 30, 8), 422, "INVALID_DURATION"],
      [seriesBody(W.s1.id, "2026-11-17", "18:00", 270, 8), 422, "INVALID_DURATION"],
    ];
    for (const [body, status, code, message] of cases) {
      const res = await getPreview(ka.cookie, q(body));
      expect(res.status, code).toBe(status);
      expect(res.body.error.code).toBe(code);
      if (message) expect(res.body.error.message).toBe(message);
    }
  });

  it("TC-006: BOOKED / MINE / đơn huỷ; không lộ dữ liệu đơn khác; KB thấy ngược lại; Q-QA-02 trùng cả hai → BOOKED", async () => {
    const a = await clusterA();
    await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-08", "19:00"),
    });
    const kaRow = await mkBooking({
      userId: ka.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-22", "18:00"),
      status: BookingStatus.PENDING,
    });
    await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-11-24", "18:00"),
      minutes: 90,
      status: BookingStatus.CANCELLED,
    });
    await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-29", "17:00"),
      minutes: 90,
      status: BookingStatus.CHECKED_IN,
    });
    const res = await getPreview(ka.cookie, q(s8(a.s1.id)));
    expect(res.status).toBe(200);
    const av = res.body.data.sessions.map((s: { availability: string }) => s.availability);
    expect(av).toEqual([
      "AVAILABLE",
      "AVAILABLE",
      "AVAILABLE",
      "BOOKED",
      "AVAILABLE",
      "MINE",
      "BOOKED",
      "AVAILABLE",
    ]);
    expect(res.body.data.conflictCount).toBe(3);
    expect(res.body.data.conflictDates).toEqual(["2026-12-08", "2026-12-22", "2026-12-29"]);
    expect(res.body.data.totalPrice).toBe("3600000");
    const text = JSON.stringify(res.body);
    for (const word of [`"id"`, "userId", "recurringId", kb.user.email, "Khách test"]) {
      expect(text).not.toContain(word);
    }
    expect(Object.keys(res.body.data.sessions[3]).sort()).toEqual([
      "availability",
      "date",
      "endAt",
      "index",
      "price",
      "startAt",
    ]);

    const asKb = await getPreview(kb.cookie, q(s8(a.s1.id)));
    expect(asKb.body.data.sessions[3].availability).toBe("MINE");
    expect(asKb.body.data.sessions[5].availability).toBe("BOOKED");
    expect(kaRow.id).toBeGreaterThan(0);

    // Q-QA-02: buổi 6 thêm đơn của KB chồng → vừa của mình vừa của người khác → BOOKED
    await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-22", "19:00"),
      minutes: 60,
    });
    const mixed = await getPreview(ka.cookie, q(s8(a.s1.id)));
    expect(mixed.body.data.sessions[5].availability).toBe("BOOKED");
  });

  it("TC-007: chạm mép, ngày khác, sân khác, trước / sau chuỗi → AVAILABLE; chồng buổi đầu / buổi cuối → BOOKED", async () => {
    const free: [string, string, number, "s1" | "s2"][] = [
      ["2026-12-01", "19:30", 60, "s1"], // liền sau
      ["2026-12-01", "17:00", 60, "s1"], // liền trước
      ["2026-11-17", "14:00", 240, "s1"], // kết thúc đúng lúc buổi đầu bắt đầu
      ["2026-12-02", "18:00", 90, "s1"], // Thứ Tư
      ["2026-12-01", "18:00", 90, "s2"], // sân khác
      ["2027-01-12", "18:00", 90, "s1"], // sau buổi cuối
    ];
    for (const [date, start, minutes, court] of free) {
      const a = await clusterA();
      await mkBooking({
        userId: kb.user.id,
        courtId: a[court].id,
        startAt: vn(date, start),
        minutes,
      });
      const res = await getPreview(ka.cookie, q(s8(a.s1.id)));
      expect(res.body.data.conflictCount, `${date} ${start} ${court}`).toBe(0);
    }
    const busy: [string, string, number, number][] = [
      ["2026-11-17", "14:30", 240, 0], // 240 phút, chồng buổi đầu (cận dưới khoảng bao)
      ["2027-01-05", "19:00", 60, 7], // buổi cuối (cận trên khoảng bao)
    ];
    for (const [date, start, minutes, index] of busy) {
      const a = await clusterA();
      await mkBooking({ userId: kb.user.id, courtId: a.s1.id, startAt: vn(date, start), minutes });
      const res = await getPreview(ka.cookie, q(s8(a.s1.id)));
      expect(res.body.data.conflictCount).toBe(1);
      expect(res.body.data.sessions[index].availability).toBe("BOOKED");
    }
  });

  it("TC-008: chỉ đọc – không tạo gì; không chờ khoá sân; không tiêu lượt bookingLimiter", async () => {
    const a = await clusterA();
    const before = await countAll();
    for (let i = 0; i < 5; i++) {
      expect((await getPreview(ka.cookie, q(s8(a.s1.id)))).status).toBe(200);
    }
    expect(await countAll()).toEqual(before);

    // (b) giữ khoá sân, xem trước vẫn trả ngay
    const lock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${a.s1.id} FOR UPDATE`,
    );
    try {
      const t0 = performance.now();
      const res = await getPreview(ka.cookie, q(s8(a.s1.id)));
      expect(res.status).toBe(200);
      expect(performance.now() - t0).toBeLessThan(1_000);
    } finally {
      await lock.release();
    }

    // (c) limiter limit 2: 5 × P rồi R vẫn qua limiter (không 429)
    const limited = express();
    limited.use(express.json());
    limited.use(cookieParser());
    limited.use(
      "/api/recurring-bookings",
      createRecurringRouter({
        limiter: createRateLimiter({
          windowMs: 60_000,
          limit: 2,
          message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
          keyGenerator: bookingRateKey,
        }),
      }),
    );
    limited.use(notFoundHandler);
    limited.use(errorHandler);
    const kc = await createCustomer();
    for (let i = 0; i < 5; i++) {
      const res = await request(limited)
        .get("/api/recurring-bookings/preview")
        .query(q(s8(a.s1.id)))
        .set("Cookie", kc.cookie);
      expect(res.status).toBe(200);
    }
    const post = await request(limited)
      .post("/api/recurring-bookings")
      .set("Cookie", kc.cookie)
      .send(s8(a.s1.id));
    expect(post.status).toBe(201);
  });

  it("TC-009: trường lạ bị bỏ; startAt dạng +07:00 → giống TC-001", async () => {
    const extra = await getPreview(ka.cookie, {
      ...q(s8(W.s1.id)),
      dayOfWeek: "5",
      startTime: "07:00",
      userId: String(kb.user.id),
    });
    expect(extra.status).toBe(200);
    expect(extra.body.data).toMatchObject({ dayOfWeek: 2, startTime: "18:00", endTime: "19:30" });
    const local = await getPreview(ka.cookie, {
      courtId: String(W.s1.id),
      startAt: "2026-11-17T18:00:00+07:00",
      endAt: "2026-11-17T19:30:00+07:00",
      weeks: "8",
    });
    expect(local.status).toBe(200);
    expect(local.body.data.sessions[0].startAt).toBe("2026-11-17T11:00:00.000Z");
    expect(local.body.data.dayOfWeek).toBe(2);
  });
});

describe("T-1: limiter riêng của xem trước (recurring-preview:user:<id>)", () => {
  it("limit 3: lượt thứ 4 → 429 TOO_MANY_REQUESTS (no-store), kể cả request sai dữ liệu; POST đặt chuỗi và khách khác không bị ảnh hưởng", async () => {
    const limited = express();
    limited.use(express.json());
    limited.use(cookieParser());
    limited.use(
      "/api/recurring-bookings",
      createRecurringRouter({ previewLimiter: createRecurringPreviewLimiter(3) }),
    );
    limited.use(notFoundHandler);
    limited.use(errorHandler);
    const a = await clusterA();
    const kc = await createCustomer();
    const kd = await createCustomer();
    const preview = (cookie: string, query: Record<string, unknown>) =>
      request(limited).get("/api/recurring-bookings/preview").query(query).set("Cookie", cookie);

    expect((await preview(kc.cookie, q(s8(a.s1.id)))).status).toBe(200);
    expect((await preview(kc.cookie, { weeks: "abc" })).status).toBe(400); // vẫn bị đếm
    expect((await preview(kc.cookie, q(s8(a.s1.id)))).status).toBe(200);
    const blocked = await preview(kc.cookie, q(s8(a.s1.id)));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(blocked.headers["cache-control"]).toBe("no-store");

    // Đặt chuỗi dùng bộ đếm khác (bookingLimiter) → vẫn đặt được
    const post = await request(limited)
      .post("/api/recurring-bookings")
      .set("Cookie", kc.cookie)
      .send(s8(a.s1.id));
    expect(post.status).toBe(201);
    // Đếm theo tài khoản: khách khác vẫn xem được
    expect((await preview(kd.cookie, q(s8(a.s2.id)))).status).toBe(200);
  });

  it("chưa đăng nhập → 401 trước limiter (không tiêu lượt theo IP của limiter xem trước)", async () => {
    const limited = express();
    limited.use(cookieParser());
    limited.use(
      "/api/recurring-bookings",
      createRecurringRouter({ previewLimiter: createRecurringPreviewLimiter(1) }),
    );
    limited.use(notFoundHandler);
    limited.use(errorHandler);
    for (let i = 0; i < 3; i++) {
      const res = await request(limited).get("/api/recurring-bookings/preview");
      expect(res.status).toBe(401);
    }
  });
});

import { deleteBookings } from "../../../test/bookingCleanup";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
  rule,
  seedUpcoming,
  setRules,
} from "../../../test/bookingFixtures";
import { drainNotifications, ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import {
  HOUR,
  MINUTE,
  NOW,
  OLD_CREATED_AT,
  S8_DATES,
  type World,
  activeSeriesCount,
  cancelSeries,
  countAll,
  createRecurringRow,
  getPreview,
  getSeries,
  mkBooking,
  plus,
  postRecurring,
  recurringWorld,
  s8,
  seriesBody,
  vn,
} from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { BOOKING_LIMIT, bookingRateKey } from "../bookings/booking.rateLimit";
import { createBookingRouter } from "../bookings/booking.routes";
import { createRecurringRouter } from "./recurring.routes";
import { createRecurringSchema } from "./recurring.schema";
import { createRecurring } from "./recurring.service";

// recurring TC-010..TC-042, TC-046: POST /api/recurring-bookings (design 2.4). Cần MySQL test.
// "Bây giờ" = 18:00 Chủ Nhật 15/11/2026 giờ VN (chỉ giả Date). Mỗi ca dùng sân / khách mới khi có
// dữ liệu ảnh hưởng nhau.

const VIEW_KEYS = [
  "cancellableCount",
  "court",
  "dayOfWeek",
  "endDate",
  "endTime",
  "id",
  "sessions",
  "startDate",
  "startTime",
  "status",
  "totalPrice",
  "venue",
  "weeks",
];
const CONFLICT_MESSAGE = "Có buổi đã có người đặt, chưa có buổi nào được đặt";
const LIMIT_ERROR = {
  code: "RECURRING_LIMIT_REACHED",
  message: "Bạn đã có 3 chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm",
};

let W: World;

const newCustomer = createCustomer;
const codeOf = (res: request.Response): string | undefined => res.body?.error?.code;
const datesOf = (res: request.Response): string[] => res.body?.error?.details?.conflictDates;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  W = await recurringWorld();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.setSystemTime(NOW);
  delete process.env["TZ"];
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Gửi yêu cầu và kiểm "không tạo gì" (đếm cả DB trước / sau)
const expectNothingCreated = async (send: () => PromiseLike<request.Response>) => {
  const before = await countAll();
  const res = await send();
  expect(await countAll()).toEqual(before);
  return res;
};

// 3 chuỗi đang hoạt động có sẵn (Prisma) trên 3 sân riêng, mọi buổi huỷ được
const seedThreeSeries = async (userId: number) => {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = await clusterA();
    out.push(
      await createRecurringRow({
        userId,
        courtId: a.s1.id,
        date: "2026-11-20",
        start: "08:00",
        weeks: 2,
      }),
    );
  }
  return out;
};

describe("2. Đặt chuỗi – thành công và dữ liệu ghi", () => {
  it("TC-010: S8 → 201 RecurringView đúng tập khoá; DB 1 chuỗi + 8 buổi CONFIRMED 450000", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "3600000" }));
    expect(res.status).toBe(201);
    expect(res.get("Cache-Control")).toBe("no-store");
    const data = res.body.data;
    expect(Object.keys(data).sort()).toEqual(VIEW_KEYS);
    expect(data).toMatchObject({
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      startDate: "2026-11-17",
      endDate: "2027-01-05",
      weeks: 8,
      status: "ACTIVE",
      totalPrice: "3600000",
      cancellableCount: 8,
      court: { id: a.s1.id, name: "Sân 1", sport: { id: a.pickleball.id } },
      venue: { id: a.venue.id, slug: a.venue.slug, isActive: true },
    });
    expect(res.body.meta).toEqual({ serverTime: "2026-11-15T11:00:00.000Z" });
    expect(data.sessions).toHaveLength(8);
    data.sessions.forEach(
      (
        s: {
          index: number;
          startAt: string;
          status: string;
          totalPrice: string;
          cancellable: boolean;
          cancelDeadline: string;
        },
        i: number,
      ) => {
        expect(s).toMatchObject({
          index: i + 1,
          startAt: `${S8_DATES[i]}T11:00:00.000Z`,
          endAt: `${S8_DATES[i]}T12:30:00.000Z`,
          status: "CONFIRMED",
          totalPrice: "450000",
          cancellable: true,
        });
        expect(s.cancelDeadline).toBe(
          new Date(new Date(s.startAt).getTime() - 24 * HOUR).toISOString(),
        );
      },
    );
    const text = JSON.stringify(res.body);
    for (const word of ["userId", "createdAt", "recurringId", ka.user.email]) {
      expect(text).not.toContain(word);
    }

    const series = await prisma.recurringBooking.findMany({ where: { userId: ka.user.id } });
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({
      id: data.id,
      courtId: a.s1.id,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      weeks: 8,
    });
    const rows = await prisma.booking.findMany({
      where: { userId: ka.user.id },
      orderBy: { startAt: "asc" },
    });
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect(r).toMatchObject({
        recurringId: data.id,
        courtId: a.s1.id,
        status: BookingStatus.CONFIRMED,
        cancelledAt: null,
      });
      expect(r.totalPrice.toString()).toBe("450000");
    }
  });

  it("TC-011: start_date lưu đúng ngày VN; Cụm Z 00:00 Thứ Tư → day_of_week 3, start_date 18/11", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(ka.cookie, s8(a.s1.id));
    expect(res.status).toBe(201);
    const raw = await prisma.$queryRaw<{ d: string }[]>`
      SELECT CAST(start_date AS CHAR) AS d FROM recurring_bookings WHERE id = ${res.body.data.id}`;
    expect(raw[0]?.d).toBe("2026-11-17");
    expect((await getSeries(ka.cookie, res.body.data.id)).body.data.startDate).toBe("2026-11-17");

    const z = await postRecurring(ka.cookie, seriesBody(W.z1.id, "2026-11-18", "00:00", 60, 3));
    expect(z.status).toBe(201);
    expect(z.body.data.sessions[0].startAt).toBe("2026-11-17T17:00:00.000Z");
    expect(z.body.data.sessions.map((s: { startAt: string }) => s.startAt)).toEqual([
      "2026-11-17T17:00:00.000Z",
      "2026-11-24T17:00:00.000Z",
      "2026-12-01T17:00:00.000Z",
    ]);
    const zRaw = await prisma.$queryRaw<{ d: string; dow: number; st: string }[]>`
      SELECT CAST(start_date AS CHAR) AS d, day_of_week AS dow, start_time AS st
      FROM recurring_bookings WHERE id = ${z.body.data.id}`;
    expect(zRaw[0]).toEqual({ d: "2026-11-18", dow: 3, st: "00:00" });
    expect(z.body.data).toMatchObject({
      dayOfWeek: 3,
      startDate: "2026-11-18",
      endDate: "2026-12-02",
    });
    expect(z.body.data.sessions.map((s: { index: number }) => s.index)).toEqual([1, 2, 3]);
  });

  it("TC-012: buổi kết thúc 24:00 → endTime '24:00', endAt 17:00Z cùng ngày UTC", async () => {
    const ka = await newCustomer();
    const res = await postRecurring(ka.cookie, seriesBody(W.n1.id, "2026-11-17", "23:00", 60, 3));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ endTime: "24:00", dayOfWeek: 2 });
    const row = await prisma.recurringBooking.findUniqueOrThrow({
      where: { id: res.body.data.id },
    });
    expect(row.endTime).toBe("24:00");
    for (const s of res.body.data.sessions as { startAt: string; endAt: string }[]) {
      expect(s.endAt.slice(0, 10)).toBe(s.startAt.slice(0, 10));
      expect(s.endAt.slice(11)).toBe("17:00:00.000Z");
    }
  });

  it("TC-013: TZ=America/New_York, chuỗi 12 tuần qua 14/03/2027 → mọi buổi 18:00 VN", async () => {
    process.env["TZ"] = "America/New_York";
    vi.setSystemTime(vn("2027-03-07", "18:00"));
    const ka = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(ka.cookie, seriesBody(a.s1.id, "2027-03-09", "18:00", 90, 12));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      startDate: "2027-03-09",
      dayOfWeek: 2,
      endDate: "2027-05-25",
    });
    const sessions = res.body.data.sessions as { startAt: string }[];
    expect(sessions).toHaveLength(12);
    for (const s of sessions) expect(s.startAt.slice(10)).toBe("T11:00:00.000Z");
    expect(sessions[11]?.startAt).toBe("2027-05-25T11:00:00.000Z");
  });

  it("TC-014: giá theo phút qua 2 khung (16:30–18:00) → 400000 / buổi, tổng 1600000", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(
      ka.cookie,
      seriesBody(a.s1.id, "2026-11-17", "16:30", 90, 4, { expectedTotal: "1600000" }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("1600000");
    for (const s of res.body.data.sessions) expect(s.totalPrice).toBe("400000");
    const rows = await prisma.booking.findMany({ where: { recurringId: res.body.data.id } });
    expect(rows.map((r) => r.totalPrice.toString())).toEqual(Array(4).fill("400000"));
    expect(rows[0]?.totalPrice).toBeInstanceOf(Prisma.Decimal);
  });

  it("TC-015: không nhận userId / status / giá / thứ / giờ / ngày từ request", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(
      ka.cookie,
      s8(a.s1.id, {
        userId: kb.user.id,
        status: "CANCELLED",
        totalPrice: "1",
        recurringId: 999,
        dayOfWeek: 5,
        startTime: "07:00",
        endTime: "08:00",
        startDate: "2026-11-20",
        pricePerSession: "1",
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      startDate: "2026-11-17",
      totalPrice: "3600000",
    });
    const rows = await prisma.booking.findMany({ where: { recurringId: res.body.data.id } });
    expect(rows.every((r) => r.userId === ka.user.id && r.status === BookingStatus.CONFIRMED)).toBe(
      true,
    );
    expect(rows.every((r) => r.totalPrice.toString() === "450000")).toBe(true);
    expect(await prisma.booking.count({ where: { userId: kb.user.id } })).toBe(0);
    expect(await prisma.recurringBooking.count({ where: { userId: kb.user.id } })).toBe(0);
  });

  it("TC-016: sau khi đặt, lưới giờ 08/12 hiện 18:00–19:00 BOOKED; KB đặt chồng → 409", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    // 08/12 nằm ngoài 14 ngày của 15/11 → xem lưới / đặt lẻ ở "bây giờ" 01/12 (KB tạo sau khi đổi
    // giờ để cookie chưa hết hạn)
    vi.setSystemTime(vn("2026-12-01", "20:00"));
    const kb = await newCustomer();
    const grid = await request(app)
      .get(`/api/venues/${a.venue.slug}/availability`)
      .query({ date: "2026-12-08" });
    expect(grid.status).toBe(200);
    const court = grid.body.data.courts.find((c: { id: number }) => c.id === a.s1.id);
    const statusAt = (start: string) =>
      court.cells.find((c: { start: string }) => c.start === start)?.status;
    expect([
      statusAt("17:30"),
      statusAt("18:00"),
      statusAt("18:30"),
      statusAt("19:00"),
      statusAt("19:30"),
    ]).toEqual(["AVAILABLE", "BOOKED", "BOOKED", "BOOKED", "AVAILABLE"]);
    const res = await postBookingBody(kb.cookie, bookingBody(a.s1.id, "2026-12-08", "18:30"));
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe("BOOKING_CONFLICT");
  });

  it("TC-017: expectedTotal tuỳ chọn; dạng sai → 400 field expectedTotal, không tạo gì", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    for (const expectedTotal of [
      "03600000",
      "3600000.00",
      "-1",
      "3.6e6",
      3600000,
      "",
      "123456789012345",
    ]) {
      const res = await expectNothingCreated(() =>
        postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal })),
      );
      expect(res.status, String(expectedTotal)).toBe(400);
      expect(res.body.error.details).toEqual([
        { field: "expectedTotal", message: "Tổng tiền không hợp lệ" },
      ]);
    }
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
  });
});

describe("3. Đặt chuỗi – lỗi và thứ tự kiểm tra", () => {
  it("TC-020: 401 × 3, 403 × 3 (vai trò trước validate), no-store, không tạo gì", async () => {
    const gone = await newCustomer();
    await prisma.user.delete({ where: { id: gone.user.id } });
    const nv = await newCustomer({ role: Role.STAFF });
    const ql = await newCustomer({ role: Role.ADMIN });
    const body = s8(W.s1.id);
    const cases: [string | undefined, object, number][] = [
      [undefined, body, 401],
      ["access_token=hong", body, 401],
      [gone.cookie, body, 401],
      [nv.cookie, body, 403],
      [ql.cookie, body, 403],
      [ql.cookie, { ...body, weeks: "abc" }, 403],
    ];
    for (const [cookie, b, status] of cases) {
      const res = await expectNothingCreated(() => postRecurring(cookie, b));
      expect(res.status).toBe(status);
      expect(res.get("Cache-Control")).toBe("no-store");
      if (status === 403) expect(codeOf(res)).toBe("FORBIDDEN");
      else expect(["UNAUTHORIZED", "SESSION_EXPIRED"]).toContain(codeOf(res));
    }
  });

  it("TC-021: weeks sai, body sai, JSON hỏng → 400 (không 500, không lộ stack)", async () => {
    const ka = await newCustomer();
    for (const weeks of [1, 13, 0, 2.5, "4", "abc", null, undefined]) {
      const res = await expectNothingCreated(() =>
        postRecurring(ka.cookie, s8(W.s1.id, { weeks })),
      );
      expect(res.status, String(weeks)).toBe(400);
      expect(res.body.error.details).toContainEqual({
        field: "weeks",
        message: "Số tuần từ 2 đến 12",
      });
    }
    expect((await postRecurring(ka.cookie, [])).status).toBe(400);
    const broken = await request(app)
      .post("/api/recurring-bookings")
      .set("Cookie", ka.cookie)
      .set("Content-Type", "application/json")
      .send('{"courtId": 1, "weeks":');
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toMatch(/at .*\.(ts|js)/);
    for (const body of [
      seriesBody(W.s1.id, "2026-11-17", "18:10", 80, 8),
      { ...s8(W.s1.id), endAt: s8(W.s1.id).startAt },
      { ...s8(W.s1.id), courtId: "abc" },
    ]) {
      expect((await postRecurring(ka.cookie, body)).status).toBe(400);
    }
  });

  it("TC-022: PAST_TIME, biên now, OUT_OF_BOOKING_WINDOW theo ngày VN, +13 × 12 tuần, INVALID_DURATION", async () => {
    const ka = await newCustomer();
    for (const start of ["17:30", "18:00"]) {
      const res = await expectNothingCreated(() =>
        postRecurring(ka.cookie, seriesBody(W.s1.id, "2026-11-15", start, 60, 4)),
      );
      expect(res.status).toBe(422);
      expect(codeOf(res)).toBe("PAST_TIME");
    }
    vi.setSystemTime(new Date(NOW.getTime() - 1));
    const a = await clusterA();
    expect(
      (await postRecurring(ka.cookie, seriesBody(a.s1.id, "2026-11-15", "18:00", 60, 2))).status,
    ).toBe(201);
    vi.setSystemTime(NOW);

    const out = await expectNothingCreated(() =>
      postRecurring(ka.cookie, seriesBody(W.s1.id, "2026-11-29", "18:00", 90, 4)),
    );
    expect(out.status).toBe(422);
    expect(out.body.error).toEqual({
      code: "OUT_OF_BOOKING_WINDOW",
      message: "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới",
    });
    const kc = await newCustomer();
    const a2 = await clusterA();
    const far = await postRecurring(kc.cookie, seriesBody(a2.s1.id, "2026-11-28", "18:00", 90, 12));
    expect(far.status).toBe(201);
    expect(far.body.data.endDate).toBe("2027-02-13");

    for (const minutes of [30, 270]) {
      const res = await postRecurring(
        ka.cookie,
        seriesBody(W.s1.id, "2026-11-17", "18:00", minutes, 4),
      );
      expect(codeOf(res)).toBe("INVALID_DURATION");
    }

    vi.setSystemTime(vn("2026-11-15", "23:50"));
    const z = await expectNothingCreated(() =>
      postRecurring(ka.cookie, seriesBody(W.z1.id, "2026-11-29", "00:00", 60, 3)),
    );
    expect(codeOf(z)).toBe("OUT_OF_BOOKING_WINDOW");
  });

  it("TC-023: NOT_FOUND, COURT_UNAVAILABLE × 3, OUTSIDE_OPENING_HOURS × 2, NO_PRICE_RULE – không tạo gì", async () => {
    const ka = await newCustomer();
    const cases: [object, number, string, string?][] = [
      [s8(2147483647), 404, "NOT_FOUND", "Sân không tồn tại"],
      [s8(W.a3.id), 422, "COURT_UNAVAILABLE"],
      [s8(W.x1.id), 422, "COURT_UNAVAILABLE"],
      [s8(W.m1.id), 422, "COURT_UNAVAILABLE"],
      [seriesBody(W.s1.id, "2026-11-17", "22:30", 60, 8), 422, "OUTSIDE_OPENING_HOURS"],
      [seriesBody(W.z1.id, "2026-11-17", "23:00", 120, 3), 422, "OUTSIDE_OPENING_HOURS"],
      [s8(W.g1.id), 422, "NO_PRICE_RULE"],
    ];
    for (const [body, status, code, message] of cases) {
      const res = await expectNothingCreated(() => postRecurring(ka.cookie, body));
      expect(res.status, code).toBe(status);
      expect(codeOf(res)).toBe(code);
      if (message) expect(res.body.error.message).toBe(message);
    }
  });

  it("TC-024: trùng 1 buổi → 409 BOOKING_CONFLICT + conflictDates, KHÔNG tạo buổi nào; KB huỷ → 201", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const kbRow = await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-01", "18:00"),
    });
    const res = await expectNothingCreated(() =>
      postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "3600000" })),
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "BOOKING_CONFLICT",
      message: CONFLICT_MESSAGE,
      details: { conflictDates: ["2026-12-01"] },
    });
    expect(JSON.stringify(res.body)).not.toContain("userId");
    expect(await prisma.booking.count({ where: { userId: ka.user.id } })).toBe(0);
    expect((await cancelMine(kb.cookie, kbRow.id)).status).toBe(200);
    expect((await postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "3600000" }))).status).toBe(
      201,
    );
  });

  it.each([BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN])(
    "TC-025: nhiều buổi trùng (đơn %s) → conflictDates tăng dần, không lặp; chỉ trùng buổi 4 → 409",
    async (status) => {
      const ka = await newCustomer();
      const kb = await newCustomer();
      const a = await clusterA();
      const mk = (date: string, start: string, minutes: number) =>
        mkBooking({
          userId: kb.user.id,
          courtId: a.s1.id,
          startAt: vn(date, start),
          minutes,
          status,
        });
      await mk("2026-12-01", "18:00", 30);
      await mk("2026-12-01", "19:00", 30);
      await mk("2026-12-22", "17:30", 60);
      await mk("2027-01-05", "19:00", 60);
      const res = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
      expect(res.status).toBe(409);
      expect(datesOf(res)).toEqual(["2026-12-01", "2026-12-22", "2027-01-05"]);

      const b = await clusterA();
      await mkBooking({
        userId: kb.user.id,
        courtId: b.s1.id,
        startAt: vn("2026-12-08", "18:30"),
        status,
      });
      const only4 = await expectNothingCreated(() => postRecurring(ka.cookie, s8(b.s1.id)));
      expect(only4.status).toBe(409);
      expect(datesOf(only4)).toEqual(["2026-12-08"]);
    },
  );

  it("TC-026: chạm mép, Thứ Tư, sân khác, sau chuỗi, đơn huỷ không chặn → 201 đủ 8 buổi", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const add = (
      userId: number,
      courtId: number,
      date: string,
      start: string,
      minutes: number,
      status?: BookingStatus,
    ) => mkBooking({ userId, courtId, startAt: vn(date, start), minutes, status });
    await add(kb.user.id, a.s1.id, "2026-12-01", "19:30", 60);
    await add(kb.user.id, a.s1.id, "2026-12-01", "17:00", 60);
    await add(kb.user.id, a.s1.id, "2026-11-17", "14:00", 240);
    await add(kb.user.id, a.s1.id, "2026-12-02", "18:00", 90);
    await add(kb.user.id, a.s2.id, "2026-12-01", "18:00", 90);
    await add(kb.user.id, a.s1.id, "2027-01-12", "18:00", 90);
    await add(kb.user.id, a.s1.id, "2026-11-24", "18:00", 90, BookingStatus.CANCELLED);
    await add(ka.user.id, a.s1.id, "2026-12-01", "18:00", 90, BookingStatus.CANCELLED);
    const res = await postRecurring(ka.cookie, s8(a.s1.id));
    expect(res.status).toBe(201);
    expect(res.body.data.sessions).toHaveLength(8);
  });

  it("TC-027: thứ tự kiểm tra khi 2 điều kiện sai cùng lúc (TL-7)", async () => {
    const nv = await newCustomer({ role: Role.STAFF });
    const ka = await newCustomer();
    const kb = await newCustomer();
    const past = (court: number, minutes = 60, weeks: unknown = 4) =>
      seriesBody(court, "2026-11-15", "17:00", minutes, weeks);
    const run = async (cookie: string, body: object) =>
      expectNothingCreated(() => postRecurring(cookie, body));

    expect((await run(nv.cookie, s8(W.s1.id, { weeks: 13 }))).status).toBe(403); // (a)
    expect((await run(ka.cookie, past(W.s1.id, 60, 13))).status).toBe(400); // (b)
    expect(codeOf(await run(ka.cookie, past(W.s1.id, 270)))).toBe("INVALID_DURATION"); // (c)
    expect(codeOf(await run(ka.cookie, seriesBody(2147483647, "2026-11-29", "18:00", 60, 4)))).toBe(
      "OUT_OF_BOOKING_WINDOW",
    ); // (d)
    expect(codeOf(await run(ka.cookie, past(2147483647)))).toBe("PAST_TIME"); // (e)
    expect(codeOf(await run(ka.cookie, seriesBody(W.a3.id, "2026-11-17", "22:30", 60, 4)))).toBe(
      "COURT_UNAVAILABLE",
    ); // (f)
    const g = await clusterA();
    await mkBooking({ userId: kb.user.id, courtId: g.s1.id, startAt: vn("2026-11-24", "22:30") });
    expect(codeOf(await run(ka.cookie, seriesBody(g.s1.id, "2026-11-17", "22:30", 60, 4)))).toBe(
      "OUTSIDE_OPENING_HOURS",
    ); // (g)

    // (h) 3 chuỗi đang hoạt động + trùng → BOOKING_CONFLICT (trùng trước giới hạn)
    const k3 = await newCustomer();
    await seedThreeSeries(k3.user.id);
    const h = await clusterA();
    await mkBooking({ userId: kb.user.id, courtId: h.s1.id, startAt: vn("2026-12-01", "18:00") });
    const resH = await run(k3.cookie, s8(h.s1.id));
    expect(codeOf(resH)).toBe("BOOKING_CONFLICT");
    // (i) 3 chuỗi + thiếu giá → RECURRING_LIMIT_REACHED (8b trước 9)
    expect(codeOf(await run(k3.cookie, s8(W.g1.id)))).toBe("RECURRING_LIMIT_REACHED");
    // (j) trùng + thiếu giá → BOOKING_CONFLICT
    const j = await clusterA();
    const g1 = await prisma.court.create({
      data: { name: "Sân G1j", venueId: j.venue.id, sportId: j.pickleball.id },
    });
    await mkBooking({ userId: kb.user.id, courtId: g1.id, startAt: vn("2026-11-24", "18:00") });
    expect(codeOf(await run(ka.cookie, s8(g1.id)))).toBe("BOOKING_CONFLICT");
    // (k) thiếu giá + expectedTotal sai → NO_PRICE_RULE
    expect(codeOf(await run(ka.cookie, s8(W.g1.id, { expectedTotal: "1" })))).toBe("NO_PRICE_RULE");

    // (l) 3 chuỗi, gửi lại đúng chuỗi thứ 3 → ALREADY_BOOKED, không phải RECURRING_LIMIT_REACHED
    const kl = await newCustomer();
    const l1 = await clusterA();
    const l2 = await clusterA();
    const l3 = await clusterA();
    expect((await postRecurring(kl.cookie, s8(l1.s1.id))).status).toBe(201);
    expect((await postRecurring(kl.cookie, s8(l2.s1.id))).status).toBe(201);
    const third = await postRecurring(kl.cookie, s8(l3.s1.id));
    expect(third.status).toBe(201);
    const again = await run(kl.cookie, s8(l3.s1.id));
    expect(again.status).toBe(409);
    expect(codeOf(again)).toBe("ALREADY_BOOKED");
    expect(again.body.error.details.recurring.id).toBe(third.body.data.id);
  });

  it("TC-028: PRICE_CHANGED kèm tổng mới, giá buổi, breakdown; không tạo gì; gửi lại tổng mới → 201", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const before = await getPreview(ka.cookie, { ...s8(a.s1.id), weeks: "8" });
    expect(before.body.data.totalPrice).toBe("3600000");
    await prisma.priceRule.updateMany({
      where: { courtId: a.s1.id, dayOfWeek: 2, startTime: "17:00" },
      data: { pricePerHour: new Prisma.Decimal(400_000) },
    });
    const res = await expectNothingCreated(() =>
      postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "3600000" })),
    );
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe("PRICE_CHANGED");
    const after = await getPreview(ka.cookie, { ...s8(a.s1.id), weeks: "8" });
    expect(res.body.error.details).toEqual({
      totalPrice: "4800000",
      pricePerSession: "600000",
      breakdown: after.body.data.breakdown,
    });
    const ok = await postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "4800000" }));
    expect(ok.status).toBe(201);
    for (const s of ok.body.data.sessions) expect(s.totalPrice).toBe("600000");
  });

  it("TC-029: đổi giá sau khi đặt không ảnh hưởng các buổi đã tạo", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const res = await postRecurring(ka.cookie, s8(a.s1.id));
    await prisma.priceRule.updateMany({
      where: { courtId: a.s1.id, dayOfWeek: 2 },
      data: { pricePerHour: new Prisma.Decimal(400_000) },
    });
    const view = await getSeries(ka.cookie, res.body.data.id);
    expect(view.body.data.totalPrice).toBe("3600000");
    for (const s of view.body.data.sessions) expect(s.totalPrice).toBe("450000");
    const list = await listMine(ka.cookie);
    for (const item of list.body.data) expect(item.totalPrice).toBe("450000");
  });
});

describe("4. Gửi lại và giới hạn", () => {
  it("TC-035: gửi lại y hệt / dạng +07:00 / không expectedTotal → 409 ALREADY_BOOKED kèm chuỗi", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const first = await postRecurring(ka.cookie, s8(a.s1.id, { expectedTotal: "3600000" }));
    expect(first.status).toBe(201);
    const bodies = [
      s8(a.s1.id, { expectedTotal: "3600000" }),
      {
        courtId: a.s1.id,
        startAt: "2026-11-17T18:00:00+07:00",
        endAt: "2026-11-17T19:30:00+07:00",
        weeks: 8,
      },
      s8(a.s1.id),
    ];
    for (const body of bodies) {
      const res = await expectNothingCreated(() => postRecurring(ka.cookie, body));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("ALREADY_BOOKED");
      expect(res.body.error.message).toBe("Bạn đã đặt chuỗi này rồi");
      expect(Object.keys(res.body.error.details.recurring).sort()).toEqual(VIEW_KEYS);
      expect(res.body.error.details.recurring.id).toBe(first.body.data.id);
    }
    expect(await prisma.recurringBooking.count({ where: { userId: ka.user.id } })).toBe(1);
    expect(await prisma.booking.count({ where: { userId: ka.user.id } })).toBe(8);
  });

  it("TC-036: khác weeks / ngày bắt đầu / giờ, hoặc trùng thêm đơn lẻ → BOOKING_CONFLICT", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    const cases: [object, string[]][] = [
      [seriesBody(a.s1.id, "2026-11-17", "18:00", 90, 10), S8_DATES],
      [seriesBody(a.s1.id, "2026-11-17", "18:00", 90, 4), S8_DATES.slice(0, 4)],
      [seriesBody(a.s1.id, "2026-11-24", "18:00", 90, 7), S8_DATES.slice(1)],
      [seriesBody(a.s1.id, "2026-11-17", "18:00", 60, 8), S8_DATES],
    ];
    for (const [body, dates] of cases) {
      const res = await expectNothingCreated(() => postRecurring(ka.cookie, body));
      expect(codeOf(res)).toBe("BOOKING_CONFLICT");
      expect(datesOf(res)).toEqual(dates);
    }
    const b = await clusterA();
    expect((await postRecurring(ka.cookie, s8(b.s1.id))).status).toBe(201);
    await mkBooking({ userId: ka.user.id, courtId: b.s1.id, startAt: vn("2026-12-08", "19:30") });
    const res = await expectNothingCreated(() =>
      postRecurring(ka.cookie, seriesBody(b.s1.id, "2026-11-17", "18:00", 120, 8)),
    );
    expect(codeOf(res)).toBe("BOOKING_CONFLICT");
    expect(datesOf(res)).toEqual(S8_DATES);
  });

  it("TC-037: KA gửi đúng chuỗi của KB → BOOKING_CONFLICT, không lộ chuỗi của KB", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const rb = await postRecurring(kb.cookie, s8(a.s1.id));
    expect(rb.status).toBe(201);
    const res = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "BOOKING_CONFLICT",
      message: CONFLICT_MESSAGE,
      details: { conflictDates: S8_DATES },
    });
  });

  it("TC-038: (a) huỷ lẻ 1 buổi rồi gửi lại → ALREADY_BOOKED; (b) có đơn KB lẫn vào → CONFLICT; (c) huỷ cả chuỗi → đặt lại 201", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const r1 = await postRecurring(ka.cookie, s8(a.s1.id));
    const s5 = r1.body.data.sessions[4];
    expect((await cancelMine(ka.cookie, s5.id)).status).toBe(200);
    const resA = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
    expect(codeOf(resA)).toBe("ALREADY_BOOKED");
    expect(resA.body.error.details.recurring.id).toBe(r1.body.data.id);

    await mkBooking({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-12-15", "18:00"),
      minutes: 90,
    });
    const resB = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
    expect(codeOf(resB)).toBe("BOOKING_CONFLICT");

    const c = await clusterA();
    const c1 = await postRecurring(ka.cookie, s8(c.s1.id));
    expect((await cancelSeries(ka.cookie, c1.body.data.id)).status).toBe(200);
    const c2 = await postRecurring(ka.cookie, s8(c.s1.id));
    expect(c2.status).toBe(201);
    expect(c2.body.data.id).not.toBe(c1.body.data.id);
    expect(await prisma.recurringBooking.count({ where: { id: c1.body.data.id } })).toBe(1);
  });

  it("TC-039: đúng 3 chuỗi đang hoạt động (3 cụm); chuỗi thứ 4 → 422 RECURRING_LIMIT_REACHED", async () => {
    const ka = await newCustomer();
    const a = await clusterA();
    const b = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    expect((await postRecurring(ka.cookie, s8(b.s1.id))).status).toBe(201);
    expect(
      (await postRecurring(ka.cookie, seriesBody(W.n1.id, "2026-11-17", "18:00", 90, 8))).status,
    ).toBe(201);
    // Chuỗi thứ 4 ở cụm Z (chưa có chuỗi) → giới hạn tài khoản, không phải giới hạn cụm
    const res = await expectNothingCreated(() =>
      postRecurring(ka.cookie, seriesBody(W.z1.id, "2026-11-17", "18:00", 90, 8)),
    );
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual(LIMIT_ERROR);
  });

  it("TC-040: chuỗi nào tính 'đang hoạt động' (BR-08)", async () => {
    const mkSeries = async (
      userId: number,
      sessions: { startAt: Date; endAt: Date; status: BookingStatus }[],
    ) => {
      const a = await clusterA();
      const series = await prisma.recurringBooking.create({
        data: {
          userId,
          courtId: a.s1.id,
          dayOfWeek: 0,
          startTime: "16:30",
          endTime: "18:00",
          startDate: new Date("2026-11-01T00:00:00.000Z"),
          weeks: sessions.length,
          createdAt: OLD_CREATED_AT,
        },
      });
      for (const s of sessions) {
        await prisma.booking.create({
          data: {
            userId,
            courtId: a.s1.id,
            ...s,
            totalPrice: new Prisma.Decimal(1),
            recurringId: series.id,
          },
        });
      }
    };
    const { CANCELLED, CONFIRMED, CHECKED_IN } = BookingStatus;
    const at = (d: string, t: string, minutes: number) => ({
      startAt: vn(d, t),
      endAt: plus(vn(d, t), minutes * MINUTE),
    });
    const seriesA = (u: number) =>
      mkSeries(u, [
        { ...at("2026-11-22", "16:30", 90), status: CANCELLED },
        { ...at("2026-11-29", "16:30", 90), status: CANCELLED },
      ]);
    const seriesB = (u: number) =>
      mkSeries(u, [
        { ...at("2026-11-08", "16:30", 90), status: CONFIRMED },
        { startAt: plus(NOW, -90 * MINUTE), endAt: NOW, status: CHECKED_IN }, // kết thúc đúng now
      ]);

    const ka = await newCustomer();
    await seriesA(ka.user.id);
    await seriesB(ka.user.id);
    await mkSeries(ka.user.id, [
      { startAt: plus(NOW, -60 * MINUTE), endAt: plus(NOW, 1), status: CHECKED_IN }, // (c) đang diễn ra
    ]);
    await mkSeries(ka.user.id, [
      { ...at("2026-11-22", "16:30", 90), status: CHECKED_IN }, // (d) tương lai, CHECKED_IN
      { ...at("2026-11-29", "16:30", 90), status: CANCELLED },
    ]);
    expect(await activeSeriesCount(ka.user.id, NOW)).toBe(2);
    const a = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    const fourth = await postRecurring(ka.cookie, s8(a.s2.id));
    expect(fourth.status).toBe(422);
    expect(fourth.body.error).toEqual(LIMIT_ERROR);

    const kb = await newCustomer();
    await seriesA(kb.user.id);
    await seriesB(kb.user.id);
    await seedThreeSeries(kb.user.id).then(async (three) => {
      // chỉ giữ 2 chuỗi đang chạy: huỷ hết buổi của chuỗi thứ 3
      await prisma.booking.updateMany({
        where: { recurringId: three[2]?.series.id },
        data: { status: CANCELLED },
      });
    });
    const b = await clusterA();
    expect((await postRecurring(kb.cookie, s8(b.s1.id))).status).toBe(201);
  });

  it("TC-041: huỷ cả chuỗi trả hạn mức; còn buổi giữ lại (trong 24 giờ) thì chưa trả tới khi buổi đó kết thúc (Q-QA-01)", async () => {
    const ka = await newCustomer();
    const three = await seedThreeSeries(ka.user.id);
    const a = await clusterA();
    expect(codeOf(await postRecurring(ka.cookie, s8(a.s1.id)))).toBe("RECURRING_LIMIT_REACHED");
    expect((await cancelSeries(ka.cookie, three[0]!.series.id)).status).toBe(200);
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);

    const kb = await newCustomer();
    await seedThreeSeries(kb.user.id).then(async (s) => {
      await drainNotifications(); // email TC-105
      await deleteBookings({ where: { recurringId: s[0]!.series.id } });
      await prisma.recurringBooking.delete({ where: { id: s[0]!.series.id } });
    });
    const c = await clusterA();
    // Chuỗi có buổi đầu 16/11 10:00 (còn 16 giờ, giữ lại) + 2 buổi sau
    const kept = await createRecurringRow({
      userId: kb.user.id,
      courtId: c.s1.id,
      date: "2026-11-16",
      start: "10:00",
      weeks: 3,
    });
    const x = await cancelSeries(kb.cookie, kept.series.id);
    expect(x.body.meta.cancelledCount).toBe(2);
    const b = await clusterA();
    expect(codeOf(await postRecurring(kb.cookie, s8(b.s1.id)))).toBe("RECURRING_LIMIT_REACHED");
    vi.setSystemTime(vn("2026-11-16", "11:30"));
    expect((await postRecurring(kb.cookie, s8(b.s1.id))).status).toBe(201);
  });

  it("TC-042: bookingLimiter dùng chung (limit 20): 15 B + 5 R không 429; R thứ 21 → 429, 1 R = 1 lượt; KB không bị ảnh hưởng", async () => {
    const limiter = createRateLimiter({
      ...BOOKING_LIMIT,
      limit: 20,
      keyGenerator: bookingRateKey,
    });
    const limited = express();
    limited.use(express.json({ limit: "100kb" }));
    limited.use(cookieParser());
    limited.use("/api/bookings", createBookingRouter(limiter));
    limited.use("/api/recurring-bookings", createRecurringRouter({ limiter }));
    limited.use(notFoundHandler);
    limited.use(errorHandler);
    const send = (cookie: string, path: string, body: object) =>
      request(limited).post(path).set("Cookie", cookie).send(body);

    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    for (let i = 0; i < 15; i++) {
      const res = await send(ka.cookie, "/api/bookings", { courtId: "abc" });
      expect(res.status).toBe(400);
    }
    const r1 = await send(ka.cookie, "/api/recurring-bookings", s8(a.s1.id));
    expect(r1.status).toBe(201);
    for (let i = 0; i < 4; i++) {
      const res = await send(ka.cookie, "/api/recurring-bookings", s8(a.s1.id));
      expect(res.status).toBe(409);
    }
    const before = await countAll();
    const r21 = await send(ka.cookie, "/api/recurring-bookings", s8(a.s2.id));
    expect(r21.status).toBe(429);
    expect(codeOf(r21)).toBe("TOO_MANY_REQUESTS");
    expect(await countAll()).toEqual(before);
    expect((await send(kb.cookie, "/api/recurring-bookings", s8(a.s2.id))).status).toBe(201);
  });
});

describe("5. Hai giới hạn độc lập (TC-046)", () => {
  it("TC-046: 10 đơn lẻ không chặn chuỗi; 3 chuỗi (24 buổi) không chặn đơn lẻ", async () => {
    const ka = await newCustomer();
    await seedUpcoming(ka.user.id, 10, "2026-11-16");
    const a = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);

    const kb = await newCustomer();
    for (const court of [a.s2.id, W.n1.id]) {
      expect(
        (await postRecurring(kb.cookie, seriesBody(court, "2026-11-17", "20:00", 60, 8))).status,
      ).toBe(201);
    }
    expect(
      (await postRecurring(kb.cookie, seriesBody(W.z1.id, "2026-11-17", "20:00", 60, 8))).status,
    ).toBe(201);
    const single = await postBookingBody(kb.cookie, bookingBody(a.s1.id, "2026-11-16", "10:00"));
    expect(single.status).toBe(201);
  });
});

// --- C-1 phương án B (ADR-0010, design 2.4 bước 8c, 8d) ------------------------------------------

const VENUE_LIMIT_ERROR = {
  code: "RECURRING_VENUE_LIMIT_REACHED",
  message:
    "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm",
};
const DAILY_LIMIT_ERROR = {
  code: "RECURRING_DAILY_LIMIT_REACHED",
  message: "Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau",
};

describe("6. Giới hạn 1 chuỗi đang hoạt động / cụm sân (8c)", () => {
  it("C1-01: chuỗi thứ 2 cùng cụm (sân khác, không trùng giờ) → 422 RECURRING_VENUE_LIMIT_REACHED, không tạo gì; cụm khác / khách khác vẫn đặt được", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const b = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    for (const body of [
      s8(a.s2.id),
      seriesBody(a.cl.id, "2026-11-18", "09:00", 60, 2), // môn khác, ngày khác, vẫn cùng cụm
    ]) {
      const res = await expectNothingCreated(() => postRecurring(ka.cookie, body));
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual(VENUE_LIMIT_ERROR);
    }
    expect((await postRecurring(ka.cookie, s8(b.s1.id))).status).toBe(201);
    expect((await postRecurring(kb.cookie, s8(a.s2.id))).status).toBe(201);
    // Đơn MỘT LẦN cùng cụm không bị giới hạn chuỗi
    expect(
      (await postBookingBody(ka.cookie, bookingBody(a.s2.id, "2026-11-16", "10:00"))).status,
    ).toBe(201);
  });

  it("C1-02: chỉ đếm chuỗi ĐANG HOẠT ĐỘNG – huỷ cả chuỗi / chuỗi đã chơi hết / chuỗi người khác không chặn", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const first = await postRecurring(ka.cookie, s8(a.s1.id));
    expect((await cancelSeries(ka.cookie, first.body.data.id)).status).toBe(200);
    expect((await postRecurring(ka.cookie, s8(a.s2.id))).status).toBe(201);

    const c = await clusterA();
    // Chuỗi đã chơi hết (01/11, 08/11) của KA ở cụm C
    await createRecurringRow({
      userId: ka.user.id,
      courtId: c.s1.id,
      date: "2026-11-01",
      start: "08:00",
      weeks: 2,
    });
    // Chuỗi đang hoạt động của KB ở cụm C
    await createRecurringRow({
      userId: kb.user.id,
      courtId: c.s2.id,
      date: "2026-11-20",
      start: "08:00",
      weeks: 2,
    });
    expect((await postRecurring(ka.cookie, s8(c.s1.id))).status).toBe(201);
  });

  it("C1-03: thứ tự 8 → 8b → 8c – gửi lại đúng chuỗi → ALREADY_BOOKED; trùng → BOOKING_CONFLICT; đủ 3 chuỗi → RECURRING_LIMIT_REACHED", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    const created = await postRecurring(ka.cookie, s8(a.s1.id));
    const again = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
    expect(codeOf(again)).toBe("ALREADY_BOOKED");
    expect(again.body.error.details.recurring.id).toBe(created.body.data.id);

    await mkBooking({ userId: kb.user.id, courtId: a.s2.id, startAt: vn("2026-12-01", "18:00") });
    const clash = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s2.id)));
    expect(codeOf(clash)).toBe("BOOKING_CONFLICT");

    // 3 chuỗi đang hoạt động ở 3 cụm; chuỗi mới ở cụm của chuỗi thứ nhất → 8b báo trước 8c
    const k3 = await newCustomer();
    const three = await seedThreeSeries(k3.user.id);
    const first = await prisma.court.findUniqueOrThrow({
      where: { id: three[0]!.series.courtId },
      select: { venueId: true, sportId: true },
    });
    const other = await prisma.court.create({
      data: { name: "Sân phụ", venueId: first.venueId, sportId: first.sportId },
    });
    await setRules(other.id, [rule("06:00", "23:00", 100_000)]);
    const res = await expectNothingCreated(() => postRecurring(k3.cookie, s8(other.id)));
    expect(res.body.error).toEqual(LIMIT_ERROR);
  });
});

describe("7. Giới hạn 5 chuỗi tạo trong 24 giờ (8d)", () => {
  it("C1-04: đặt rồi huỷ 5 chuỗi → chuỗi thứ 6 → 422 RECURRING_DAILY_LIMIT_REACHED, không tạo gì; đủ 24 giờ sau → 201", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    for (let i = 0; i < 5; i++) {
      const res = await postRecurring(ka.cookie, s8(a.s1.id));
      expect(res.status).toBe(201);
      expect((await cancelSeries(ka.cookie, res.body.data.id)).status).toBe(200);
    }
    const sixth = await expectNothingCreated(() => postRecurring(ka.cookie, s8(a.s1.id)));
    expect(sixth.status).toBe(422);
    expect(sixth.body.error).toEqual(DAILY_LIMIT_ERROR);
    // Không theo cụm: cụm khác cũng bị chặn; khách khác không bị ảnh hưởng
    const b = await clusterA();
    expect(codeOf(await postRecurring(ka.cookie, s8(b.s1.id)))).toBe(
      "RECURRING_DAILY_LIMIT_REACHED",
    );
    expect((await postRecurring(kb.cookie, s8(a.s1.id))).status).toBe(201);

    // Cửa sổ trượt: created_at > now − 24 giờ (5 chuỗi tạo lúc NOW)
    vi.setSystemTime(plus(NOW, 24 * HOUR - 1));
    expect(codeOf(await postRecurring(ka.cookie, s8(b.s1.id)))).toBe(
      "RECURRING_DAILY_LIMIT_REACHED",
    );
    vi.setSystemTime(plus(NOW, 24 * HOUR));
    const ok = await postRecurring(ka.cookie, s8(b.s1.id));
    expect(ok.status).toBe(201);
    const row = await prisma.recurringBooking.findUniqueOrThrow({
      where: { id: ok.body.data.id },
      select: { createdAt: true },
    });
    // created_at do service ghi = "bây giờ" của request (cùng đồng hồ với cửa sổ)
    expect(row.createdAt.toISOString()).toBe(plus(NOW, 24 * HOUR).toISOString());
  });

  it("C1-05: đếm cả chuỗi đã huỷ tạo trong 24 giờ; chuỗi tạo đúng 24 giờ trước không đếm", async () => {
    const { CANCELLED } = BookingStatus;
    const make = async (userId: number, createdAt: Date) => {
      const c = await clusterA();
      await createRecurringRow({
        userId,
        courtId: c.s1.id,
        date: "2026-11-20",
        start: "08:00",
        weeks: 2,
        statuses: [CANCELLED, CANCELLED],
        createdAt,
      });
    };
    const ka = await newCustomer();
    for (let i = 0; i < 4; i++) await make(ka.user.id, plus(NOW, -23 * HOUR));
    await make(ka.user.id, plus(NOW, -24 * HOUR)); // đúng mốc → ngoài cửa sổ
    const a = await clusterA();
    expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201); // 4 + 1 = 5
    const b = await clusterA();
    const res = await expectNothingCreated(() => postRecurring(ka.cookie, s8(b.s1.id)));
    expect(res.body.error).toEqual(DAILY_LIMIT_ERROR);
  });

  it("C1-06: thứ tự 8 → 8b → 8d – đủ 3 chuỗi đang hoạt động VÀ 5 chuỗi trong 24 giờ → RECURRING_LIMIT_REACHED; gửi lại chuỗi thứ 5 → ALREADY_BOOKED", async () => {
    const ka = await newCustomer();
    for (let i = 0; i < 2; i++) {
      const c = await clusterA();
      const r = await postRecurring(ka.cookie, s8(c.s1.id));
      expect((await cancelSeries(ka.cookie, r.body.data.id)).status).toBe(200);
    }
    const made: { courtId: number; id: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const c = await clusterA();
      const r = await postRecurring(ka.cookie, s8(c.s1.id));
      expect(r.status).toBe(201);
      made.push({ courtId: c.s1.id, id: r.body.data.id });
    }
    const d = await clusterA();
    expect(codeOf(await postRecurring(ka.cookie, s8(d.s1.id)))).toBe("RECURRING_LIMIT_REACHED");
    const again = await postRecurring(ka.cookie, s8(made[2]!.courtId));
    expect(codeOf(again)).toBe("ALREADY_BOOKED");
    expect(again.body.error.details.recurring.id).toBe(made[2]!.id);
  });
});

// people TC-075 (AC-07.8, TL-6, ADR-0012): đặt chuỗi của khách vừa bị ngừng → 401, không tạo gì
describe("Khách ngừng hoạt động (people TC-075)", () => {
  it("service: is_active = false → 401 SESSION_EXPIRED, 0 chuỗi / 0 buổi; HTTP → 401", async () => {
    const a = await clusterA();
    const kb = await createCustomer();
    await prisma.user.update({ where: { id: kb.user.id }, data: { isActive: false } });
    const input = createRecurringSchema.parse(s8(a.s1.id));
    await expect(createRecurring(kb.user.id, input)).rejects.toMatchObject({
      status: 401,
      code: "SESSION_EXPIRED",
    });
    const res = await postRecurring(kb.cookie, s8(a.s1.id));
    expect(res.status).toBe(401);
    expect(codeOf(res)).toBe("SESSION_EXPIRED");
    expect(await prisma.recurringBooking.count({ where: { userId: kb.user.id } })).toBe(0);
    expect(await prisma.booking.count({ where: { userId: kb.user.id } })).toBe(0);
  });
});

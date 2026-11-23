import { randomBytes } from "node:crypto";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import {
  D13,
  D14,
  DAY_AFTER,
  FRI,
  NOW,
  PB_RULES,
  TODAY,
  TOMORROW,
  bookingBody,
  clusterA,
  clusterH,
  clusterN,
  clusterZ,
  countBookings,
  createCustomer,
  postBookingBody,
  rule,
  seedUpcoming,
  setRules,
  singleCourtVenue,
  slot,
  vnInstant,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { putDay } from "../../../test/pricingFixtures";
import { cleanupVenueData, createBookingRow } from "../../../test/venueFixtures";
import { BOOKING_LIMIT, bookingRateKey } from "./booking.rateLimit";
import { createBookingRouter } from "./booking.routes";
import { createBookingSchema } from "./booking.schema";
import { createBooking } from "./booking.service";

// POST /api/bookings – từng yêu cầu đơn lẻ (test-cases booking mục 1–5, TC-110):
// quyền, dữ liệu gửi lên, thành công, từng mã lỗi, thứ tự kiểm tra, rate limit. Cần MySQL test.
// "Bây giờ" = Thứ Năm 12/11/2026 14:10 giờ VN (chỉ giả Date). Mỗi ca dùng sân / khách mới.

const CONFLICT = {
  code: "BOOKING_CONFLICT",
  message: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
};
const UNAVAILABLE = {
  code: "COURT_UNAVAILABLE",
  message: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
};
const outside = (hours: string) => ({
  code: "OUTSIDE_OPENING_HOURS",
  message: `Khung giờ này nằm ngoài giờ mở cửa của sân (${hours})`,
});
const DATA_KEYS = ["court", "courtId", "endAt", "id", "startAt", "status", "totalPrice", "venue"];

let admin = "";
let staff = "";

const post = postBookingBody;
const newCustomer = createCustomer;
const errorCode = (res: request.Response): string | undefined => res.body?.error?.code;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = (await newCustomer({ role: Role.ADMIN })).cookie;
  staff = (await newCustomer({ role: Role.STAFF })).cookie;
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

describe("1. Quyền và dữ liệu gửi lên", () => {
  it("TC-001: không cookie / JWT ký sai / token hết hạn / user đã xoá → 401, không tạo đơn", async () => {
    const { court } = await singleCourtVenue();
    const body = bookingBody(court.id, TOMORROW, "18:00");
    const ka = await newCustomer();
    const sign = (secret: string, expiresIn: number) =>
      `access_token=${jwt.sign({ role: Role.CUSTOMER }, secret, {
        subject: String(ka.user.id),
        expiresIn,
        algorithm: "HS256",
      })}`;
    const gone = await newCustomer();
    await prisma.user.delete({ where: { id: gone.user.id } });

    const cases: Array<[string | undefined, string]> = [
      [undefined, "UNAUTHORIZED"],
      [sign(randomBytes(32).toString("hex"), 3600), "SESSION_EXPIRED"],
      [sign(env.JWT_SECRET, -60), "SESSION_EXPIRED"],
      [gone.cookie, "SESSION_EXPIRED"],
    ];
    for (const [cookie, code] of cases) {
      const res = await post(cookie, body);
      expect(res.status).toBe(401);
      expect(errorCode(res)).toBe(code);
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
  });

  it("TC-002: NV, QL → 403 (kể cả body sai: kiểm vai trò trước validate), không tạo đơn", async () => {
    const { court } = await singleCourtVenue();
    for (const cookie of [staff, admin]) {
      for (const body of [bookingBody(court.id, TOMORROW, "18:00"), { startAt: "abc" }]) {
        const res = await post(cookie, body);
        expect(res.status).toBe(403);
        expect(res.body.error).toEqual({
          code: "FORBIDDEN",
          message: "Bạn không có quyền thực hiện thao tác này",
        });
      }
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
  });

  it("TC-003: ISO có múi giờ ('Z', '.000Z', '+07:00') → 201, DB lưu UTC", async () => {
    const ka = await newCustomer();
    for (const startAt of [
      "2026-11-13T11:00:00Z",
      "2026-11-13T11:00:00.000Z",
      "2026-11-13T18:00:00+07:00",
    ]) {
      const { court } = await singleCourtVenue();
      const res = await post(ka.cookie, {
        courtId: court.id,
        startAt,
        endAt: "2026-11-13T12:00:00.000Z",
      });
      expect(res.status).toBe(201);
      expect(res.body.data.startAt).toBe("2026-11-13T11:00:00.000Z");
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.id } });
      expect(row.startAt.toISOString()).toBe("2026-11-13T11:00:00.000Z");
    }
  });

  it("TC-004: ISO sai → 400 ở startAt / endAt, không 500, không tạo đơn", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const bad = [
      "2026-11-13T18:00:00",
      1763031600000,
      "2026",
      "2026-11-13",
      "13/11/2026 18:00",
      "2026-02-30T11:00:00Z",
      "",
      null,
      undefined,
    ];
    for (const value of bad) {
      for (const field of ["startAt", "endAt"] as const) {
        const body = { ...bookingBody(court.id, TOMORROW, "18:00"), [field]: value };
        const res = await post(ka.cookie, body);
        expect(res.status).toBe(400);
        expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
      }
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
  });

  it("TC-005: mốc 30 phút (cả startAt và endAt), kết thúc sau bắt đầu → 400", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const mark = "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)";
    const after = "Giờ kết thúc phải sau giờ bắt đầu";
    const s = (iso: string, minutes: number) =>
      new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
    const base = "2026-11-13T11:00:00.000Z";
    const cases: Array<[string, string, string, string]> = [
      ["2026-11-13T11:15:00.000Z", s("2026-11-13T11:15:00.000Z", 60), "startAt", mark],
      ["2026-11-13T11:00:30.000Z", s(base, 60), "startAt", mark],
      ["2026-11-13T11:00:00.001Z", s(base, 60), "startAt", mark],
      ["2026-11-13T18:00:00+05:45", s("2026-11-13T12:15:00.000Z", 60), "startAt", mark],
      [base, base, "endAt", after],
      [base, s(base, -60), "endAt", after],
      [base, s(base, 59), "endAt", mark],
      [base, s(base, 75), "endAt", mark],
    ];
    for (const [startAt, endAt, field, message] of cases) {
      const res = await post(ka.cookie, { courtId: court.id, startAt, endAt });
      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual({ field, message });
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
  });

  it("TC-006: courtId sai → 400 (không coerce); chuỗi số '5' → 201", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const bad = [
      "abc",
      0,
      -1,
      1.5,
      2147483648,
      null,
      undefined,
      true,
      [court.id],
      "0x10",
      "1e1",
      ` ${court.id} `,
    ];
    for (const courtId of bad) {
      const res = await post(ka.cookie, { ...bookingBody(court.id, TOMORROW, "18:00"), courtId });
      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain("courtId");
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
    const ok = await post(ka.cookie, bookingBody(String(court.id), TOMORROW, "18:00"));
    expect(ok.status).toBe(201);
    expect(ok.body.data.courtId).toBe(court.id);
  });

  it("TC-007: expectedPrice sai kiểu → 400 'Giá không hợp lệ', kể cả '0300000'", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    for (const expectedPrice of [
      "300000.00",
      "-1",
      "",
      "1e5",
      "abc",
      "1000000000000",
      300000,
      "0300000",
    ]) {
      const res = await post(
        ka.cookie,
        bookingBody(court.id, TOMORROW, "18:00", 60, { expectedPrice }),
      );
      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([
        { field: "expectedPrice", message: "Giá không hợp lệ" },
      ]);
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
  });

  it("TC-008: trường lạ (userId, totalPrice, status, recurringId, id, createdAt) bị bỏ", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const kb = await newCustomer();
    const res = await post(
      ka.cookie,
      bookingBody(court.id, TOMORROW, "18:00", 60, {
        userId: kb.user.id,
        totalPrice: "1",
        status: "CANCELLED",
        recurringId: 1,
        id: 999999,
        createdAt: "2020-01-01T00:00:00Z",
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ totalPrice: "300000", status: "CONFIRMED" });
    expect(res.body.data.id).not.toBe(999999);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.userId).toBe(ka.user.id);
    expect(row.totalPrice.toString()).toBe("300000");
    expect(row.status).toBe(BookingStatus.CONFIRMED);
    expect(row.recurringId).toBeNull();
    expect(row.createdAt.getUTCFullYear()).not.toBe(2020);
  });

  it("TC-009: body hỏng ([], chuỗi, JSON hỏng, text/plain, 1 MB) → 4xx JSON, không 500", async () => {
    const ka = await newCustomer();
    const send = (type: string, raw: string) =>
      request(app)
        .post("/api/bookings")
        .set("Cookie", ka.cookie)
        .set("Content-Type", type)
        .send(raw);
    const results = [
      await send("application/json", "[]"),
      await send("application/json", '"text"'),
      await send("application/json", '{"courtId":'),
      await send("text/plain", "courtId=1"),
      await send("application/json", JSON.stringify({ pad: "x".repeat(1024 * 1024) })),
    ];
    expect(results.map((r) => r.status)).toEqual([400, 400, 400, 400, 413]);
    for (const r of results) {
      expect(r.body.error.code).toEqual(expect.any(String));
      expect(JSON.stringify(r.body)).not.toMatch(/\bat \w|stack/);
    }
  });
});

describe("2. Đặt thành công và giá", () => {
  it("TC-010: 201, đúng tập khoá, CONFIRMED, không lộ thông tin khách; DB đúng", async () => {
    const a = await clusterA();
    const ka = await newCustomer({ name: "Khách A", phone: "0900000009" });
    const res = await post(
      ka.cookie,
      bookingBody(a.s1.id, TOMORROW, "18:00", 60, { expectedPrice: "300000" }),
    );
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data).sort()).toEqual(DATA_KEYS);
    expect(res.body.data).toMatchObject({
      courtId: a.s1.id,
      startAt: "2026-11-13T11:00:00.000Z",
      endAt: "2026-11-13T12:00:00.000Z",
      totalPrice: "300000",
      status: "CONFIRMED",
      court: {
        id: a.s1.id,
        name: "Sân 1",
        sport: { id: a.pickleball.id, name: a.pickleball.name },
      },
      venue: { id: a.venue.id, slug: a.venue.slug, name: a.venue.name, address: a.venue.address },
    });
    expect(Object.keys(res.body.data.court).sort()).toEqual(["id", "name", "sport"]);
    expect(Object.keys(res.body.data.venue).sort()).toEqual(["address", "id", "name", "slug"]);
    const json = JSON.stringify(res.body);
    for (const leak of ["userId", ka.user.email, "0900000009", "Khách A"]) {
      expect(json).not.toContain(leak);
    }
    const rows = await prisma.booking.findMany({ where: { courtId: a.s1.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: BookingStatus.CONFIRMED,
      recurringId: null,
      userId: ka.user.id,
    });
  });

  it("TC-011: giá nhiều khung theo thứ của startAt giờ VN, chuỗi Decimal", async () => {
    const cases: Array<[string, string, number, string]> = [
      [TODAY, "16:00", 120, "500000"],
      [TODAY, "16:30", 90, "400000"],
      [TODAY, "16:00", 240, "1100000"],
      [TODAY, "18:00", 90, "450000"],
    ];
    for (const [date, start, minutes, price] of cases) {
      const a = await clusterA();
      const res = await post(
        (await newCustomer()).cookie,
        bookingBody(a.s1.id, date, start, minutes),
      );
      expect(res.status).toBe(201);
      expect(typeof res.body.data.totalPrice).toBe("string");
      expect(res.body.data.totalPrice).toBe(price);
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.id } });
      expect(row.totalPrice.equals(new Prisma.Decimal(price))).toBe(true);
    }
    const a = await clusterA();
    const cl = await post((await newCustomer()).cookie, bookingBody(a.cl.id, TOMORROW, "06:00"));
    expect(cl.body.data.totalPrice).toBe("80000");
    // Sân 2 đổi riêng Thứ Sáu 17–23 @350k
    await prisma.priceRule.updateMany({
      where: { courtId: a.s2.id, dayOfWeek: FRI, startTime: "17:00" },
      data: { pricePerHour: new Prisma.Decimal(350_000) },
    });
    const s2 = await post((await newCustomer()).cookie, bookingBody(a.s2.id, TOMORROW, "18:00"));
    expect(s2.body.data.totalPrice).toBe("350000");
  });

  it("TC-012: sau khi đặt, lưới giờ ngày đó hiện ô 18:00, 18:30 là BOOKED", async () => {
    const a = await clusterA();
    expect(
      (await post((await newCustomer()).cookie, bookingBody(a.s1.id, TOMORROW, "18:00"))).status,
    ).toBe(201);
    const res = await request(app).get(`/api/venues/${a.venue.slug}/availability?date=${TOMORROW}`);
    expect(res.status).toBe(200);
    type Court = { id: number; cells: Array<{ start: string; status: string }> };
    const courts: Court[] = res.body.data.courts;
    const cell = (courtId: number, start: string) =>
      courts.find((c) => c.id === courtId)?.cells.find((x) => x.start === start)?.status;
    expect(cell(a.s1.id, "18:00")).toBe("BOOKED");
    expect(cell(a.s1.id, "18:30")).toBe("BOOKED");
    expect(cell(a.s1.id, "17:30")).toBe("AVAILABLE");
    expect(cell(a.s1.id, "19:00")).toBe("AVAILABLE");
    expect(cell(a.s2.id, "18:00")).toBe("AVAILABLE");
  });

  it("TC-013: một khách đặt 2 sân cùng giờ → cả hai 201", async () => {
    const a = await clusterA();
    const ka = await newCustomer();
    expect((await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00"))).status).toBe(201);
    expect((await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00"))).status).toBe(201);
  });

  it("TC-014: default Prisma vẫn PENDING; qua API là CONFIRMED", async () => {
    const a = await clusterA();
    const ka = await newCustomer();
    const raw = await prisma.booking.create({
      data: {
        userId: ka.user.id,
        courtId: a.s2.id,
        startAt: vnInstant(TOMORROW, "08:00"),
        endAt: vnInstant(TOMORROW, "09:00"),
        totalPrice: new Prisma.Decimal(1),
      },
    });
    expect(raw.status).toBe(BookingStatus.PENDING);
    const res = await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00"));
    expect(res.body.data.status).toBe("CONFIRMED");
  });
});

describe("3. Từng mã lỗi", () => {
  it("TC-020: thời lượng 30 / 270 / 300 / 1440 → 422 INVALID_DURATION; 60, 240 → 201", async () => {
    const { court } = await clusterZ();
    const ka = await newCustomer();
    for (const minutes of [30, 270, 300, 1440]) {
      const res = await post(ka.cookie, bookingBody(court.id, TOMORROW, "16:00", minutes));
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual({
        code: "INVALID_DURATION",
        message: "Mỗi lần đặt từ 1 đến 4 giờ",
      });
    }
    expect(await countBookings({ courtId: court.id })).toBe(0);
    expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "06:00", 60))).status).toBe(201);
    expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "16:00", 240))).status).toBe(201);
  });

  it("TC-021: PAST_TIME – đã qua, đang diễn ra, biên startAt = now", async () => {
    const { court } = await clusterZ();
    const ka = await newCustomer();
    const past = { code: "PAST_TIME", message: "Không thể đặt khung giờ đã qua" };
    for (const [date, start] of [
      [TODAY, "13:00"],
      [TODAY, "14:00"],
      ["2026-11-11", "18:00"],
    ] as const) {
      const res = await post(ka.cookie, bookingBody(court.id, date, start));
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual(past);
    }
    expect((await post(ka.cookie, bookingBody(court.id, TODAY, "14:30"))).status).toBe(201);

    const z2 = await clusterZ();
    vi.setSystemTime(vnInstant(TODAY, "14:30"));
    expect(errorCode(await post(ka.cookie, bookingBody(z2.court.id, TODAY, "14:30")))).toBe(
      "PAST_TIME",
    );
    vi.setSystemTime(new Date(vnInstant(TODAY, "14:30").getTime() - 1));
    expect((await post(ka.cookie, bookingBody(z2.court.id, TODAY, "14:30"))).status).toBe(201);
  });

  it("TC-022: cửa sổ 14 ngày theo ngày VN (+13 được, +14 không), năm 9999 → 422", async () => {
    const n = await clusterN();
    const ka = await newCustomer();
    expect((await post(ka.cookie, bookingBody(n.court.id, D13, "23:00"))).status).toBe(201);
    const crossing = await post(ka.cookie, bookingBody(n.court.id, D13, "23:30"));
    expect(crossing.body.error).toEqual(outside("06:00 – 24:00"));
    const window = {
      code: "OUT_OF_BOOKING_WINDOW",
      message: "Chỉ đặt được từ hôm nay đến 13 ngày tới",
    };
    // 26/11 00:00 VN = 25/11 17:00Z: ngày UTC vẫn là 25/11 nhưng ngày VN là +14
    const z = await clusterZ();
    const midnight = await post(ka.cookie, bookingBody(z.court.id, D14, "00:00"));
    expect(slot(D14, "00:00").startAt).toBe("2026-11-25T17:00:00.000Z");
    expect(midnight.status).toBe(422);
    expect(midnight.body.error).toEqual(window);
    expect((await post(ka.cookie, bookingBody(n.court.id, D14, "18:00"))).body.error).toEqual(
      window,
    );
    const far = await post(ka.cookie, bookingBody(n.court.id, "9999-12-31", "18:00"));
    expect(far.status).toBe(422);
    expect(far.body.error).toEqual(window);
  });

  it.each(["UTC", "America/New_York"])(
    "TC-023: biên nửa đêm VN của 'bây giờ' (TZ=%s)",
    async (tz) => {
      process.env["TZ"] = tz;
      const { court } = await clusterZ();
      const ka = await newCustomer();
      vi.setSystemTime(new Date("2026-11-12T16:50:00.000Z")); // 23:50 VN 12/11
      expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "00:00"))).status).toBe(201);
      expect(errorCode(await post(ka.cookie, bookingBody(court.id, D14, "00:00")))).toBe(
        "OUT_OF_BOOKING_WINDOW",
      );
      vi.setSystemTime(new Date("2026-11-12T17:10:00.000Z")); // 00:10 VN 13/11
      expect((await post(ka.cookie, bookingBody(court.id, D14, "00:00"))).status).toBe(201);
      expect(errorCode(await post(ka.cookie, bookingBody(court.id, TODAY, "23:00")))).toBe(
        "PAST_TIME",
      );
    },
  );

  it("TC-024: sân không tồn tại (trong giới hạn INT) → 404 NOT_FOUND", async () => {
    const res = await post(
      (await newCustomer()).cookie,
      bookingBody(2147483647, TOMORROW, "18:00"),
    );
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "NOT_FOUND", message: "Sân không tồn tại" });
  });

  it.each(["court", "venue", "sport"] as const)(
    "TC-025: %s ngừng → 422 COURT_UNAVAILABLE, không tạo đơn",
    async (what) => {
      const { sport, venue, court } = await singleCourtVenue();
      if (what === "court")
        await prisma.court.update({ where: { id: court.id }, data: { isActive: false } });
      if (what === "venue")
        await prisma.venue.update({ where: { id: venue.id }, data: { isActive: false } });
      if (what === "sport")
        await prisma.sport.update({ where: { id: sport.id }, data: { isActive: false } });
      const res = await post(
        (await newCustomer()).cookie,
        bookingBody(court.id, TOMORROW, "18:00"),
      );
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual(UNAVAILABLE);
      expect(await countBookings({ courtId: court.id })).toBe(0);
    },
  );

  it("TC-026: giờ mở cửa – chạm mép được, vượt mép / qua nửa đêm → OUTSIDE_OPENING_HOURS", async () => {
    const ka = await newCustomer();
    const a = await singleCourtVenue({ rules: [rule("00:00", "24:00", 100_000)] });
    const n = await clusterN();
    const early = await singleCourtVenue({
      openTime: "05:30",
      closeTime: "22:00",
      rules: [rule("00:00", "24:00", 100_000)],
    });
    const z = await clusterZ();
    // [sân, ngày, giờ bắt đầu, phút, giờ mở cửa trong câu lỗi | null = 201]
    // 22:00–24:00 ở cụm N dùng ngày kia để không trùng ca 23:00–24:00 ngày mai
    const cases: Array<[number, string, string, number, string | null]> = [
      [a.court.id, TOMORROW, "06:00", 60, null],
      [a.court.id, TOMORROW, "22:00", 60, null],
      [a.court.id, TOMORROW, "05:30", 60, "06:00 – 23:00"],
      [a.court.id, TOMORROW, "22:30", 60, "06:00 – 23:00"],
      [a.court.id, DAY_AFTER, "22:00", 120, "06:00 – 23:00"],
      [n.court.id, TOMORROW, "23:00", 60, null],
      [n.court.id, DAY_AFTER, "22:00", 120, null],
      [n.court.id, TOMORROW, "23:30", 60, "06:00 – 24:00"],
      [early.court.id, TOMORROW, "05:30", 60, null],
      [early.court.id, TOMORROW, "05:00", 60, "05:30 – 22:00"],
      [z.court.id, TOMORROW, "00:00", 60, null],
      [z.court.id, TOMORROW, "23:00", 120, "00:00 – 24:00"],
    ];
    for (const [courtId, date, start, minutes, hours] of cases) {
      const res = await post(ka.cookie, bookingBody(courtId, date, start, minutes));
      if (hours === null) {
        expect(res.status).toBe(201);
      } else {
        expect(res.status).toBe(422);
        expect(res.body.error).toEqual(outside(hours));
      }
    }
  });

  it.each([BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN])(
    "TC-027: đơn %s của KB gây trùng; liền kề / sân khác / ngày khác được",
    async (status) => {
      const kb = await newCustomer();
      const ka = await newCustomer();
      const cases: Array<[string, number, boolean]> = [
        ["18:00", 60, true],
        ["18:30", 60, true],
        ["17:30", 60, true],
        ["17:00", 180, true],
        ["19:00", 60, false],
        ["17:00", 60, false],
      ];
      for (const [start, minutes, clash] of cases) {
        const a = await clusterA();
        await createBookingRow({
          userId: kb.user.id,
          courtId: a.s1.id,
          startAt: vnInstant(TOMORROW, "18:00"),
          endAt: vnInstant(TOMORROW, "19:00"),
          status,
        });
        const res = await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, start, minutes));
        if (clash) {
          expect(res.status).toBe(409);
          expect(res.body).toEqual({ error: CONFLICT });
          expect(await countBookings({ courtId: a.s1.id })).toBe(1);
        } else {
          expect(res.status).toBe(201);
        }
      }
      const a = await clusterA();
      await createBookingRow({
        userId: kb.user.id,
        courtId: a.s1.id,
        startAt: vnInstant(TOMORROW, "18:00"),
        endAt: vnInstant(TOMORROW, "19:00"),
        status,
      });
      expect((await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00"))).status).toBe(201);
      expect((await post(ka.cookie, bookingBody(a.s1.id, DAY_AFTER, "18:00"))).status).toBe(201);
    },
  );

  it("TC-028: đơn CANCELLED (của khách khác hoặc của chính mình) không gây trùng", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    for (const owner of [kb.user.id, ka.user.id]) {
      const { court } = await singleCourtVenue();
      await createBookingRow({
        userId: owner,
        courtId: court.id,
        startAt: vnInstant(TOMORROW, "18:00"),
        endAt: vnInstant(TOMORROW, "19:00"),
        status: BookingStatus.CANCELLED,
      });
      expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00"))).status).toBe(201);
    }
  });

  it("TC-029: gửi lại đúng khung của chính mình → 409 ALREADY_BOOKED kèm đơn đó", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const first = await post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00"));
    expect(first.status).toBe(201);
    for (const body of [
      bookingBody(court.id, TOMORROW, "18:00"),
      {
        courtId: court.id,
        startAt: "2026-11-13T18:00:00+07:00",
        endAt: "2026-11-13T19:00:00+07:00",
      },
    ]) {
      const res = await post(ka.cookie, body);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("ALREADY_BOOKED");
      expect(res.body.error.message).toBe("Bạn đã đặt khung giờ này rồi");
      expect(Object.keys(res.body.error.details)).toEqual(["booking"]);
      expect(res.body.error.details.booking).toEqual(first.body.data);
    }
    // Đơn PENDING có sẵn của chính khách, đặt đúng khung đó
    const pending = await createBookingRow({
      userId: ka.user.id,
      courtId: court.id,
      startAt: vnInstant(TOMORROW, "20:00"),
      endAt: vnInstant(TOMORROW, "21:00"),
      status: BookingStatus.PENDING,
    });
    const res = await post(ka.cookie, bookingBody(court.id, TOMORROW, "20:00"));
    expect(res.status).toBe(409);
    expect(res.body.error.details.booking).toMatchObject({ id: pending.id, status: "PENDING" });
    expect(Object.keys(res.body.error.details.booking).sort()).toEqual(DATA_KEYS);
    expect(await countBookings({ courtId: court.id })).toBe(2);
  });

  it("TC-030: chồng một phần lên đơn của chính mình → BOOKING_CONFLICT, không details", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00"))).status).toBe(201);
    for (const [start, minutes] of [
      ["18:30", 60],
      ["18:00", 90],
      ["17:30", 90],
    ] as const) {
      const res = await post(ka.cookie, bookingBody(court.id, TOMORROW, start, minutes));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: CONFLICT });
    }
  });

  it("TC-031: trùng đúng khung đơn của KB → BOOKING_CONFLICT, không lộ gì của KB", async () => {
    const { court } = await singleCourtVenue();
    const kb = await newCustomer({ name: "Nguyễn QA", phone: "0900000001" });
    const kbBooking = await createBookingRow({
      userId: kb.user.id,
      courtId: court.id,
      startAt: vnInstant(TOMORROW, "18:00"),
      endAt: vnInstant(TOMORROW, "19:00"),
    });
    const ka = await newCustomer();
    const res = await post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00"));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: CONFLICT });
    const json = JSON.stringify(res.body);
    for (const leak of [kb.user.email, "Nguyễn QA", "0900000001", "100000"]) {
      expect(json).not.toContain(leak);
    }
    expect(json).not.toContain(`"id":${kbBooking.id}`);
    expect(json).not.toContain(`${kb.user.id}`);

    expect((await post(ka.cookie, bookingBody(court.id, TOMORROW, "20:00"))).status).toBe(201);
    const again = await post(ka.cookie, bookingBody(court.id, TOMORROW, "20:00"));
    expect(again.body.error.code).toBe("ALREADY_BOOKED");
    expect(Object.keys(again.body.error.details)).toEqual(["booking"]);
    const againJson = JSON.stringify(again.body);
    expect(againJson).not.toContain("userId");
    expect(againJson).not.toContain(ka.user.email);
  });

  // recurring-booking TC-045 (viết lại booking TC-032 theo ADR-0010, design recurring-booking 2.5):
  // giới hạn 10 đơn sắp tới CHỈ đếm đơn một lần; buổi của chuỗi định kỳ không tính (trước đây TL-3
  // của booking đếm cả buổi định kỳ).
  it("TC-032 / recurring TC-045: 9 đơn lẻ (3 cụm, mọi trạng thái giữ chỗ) + chuỗi 3 buổi → đơn lẻ 10 được, 11 → 422 (ADR-0010)", async () => {
    const ka = await newCustomer();
    await seedUpcoming(ka.user.id, 3);
    await seedUpcoming(ka.user.id, 3);
    const filler = await seedUpcoming(ka.user.id, 3);
    // Chuỗi 3 buổi sắp tới (Thứ Bảy 20:00–21:00, 14/11, 21/11, 28/11) – không tính vào giới hạn 10
    const recurring = await prisma.recurringBooking.create({
      data: {
        userId: ka.user.id,
        courtId: filler.id,
        dayOfWeek: 6,
        startTime: "20:00",
        endTime: "21:00",
        startDate: new Date(`${DAY_AFTER}T00:00:00.000Z`),
        weeks: 3,
      },
    });
    for (const date of [DAY_AFTER, "2026-11-21", "2026-11-28"]) {
      await prisma.booking.create({
        data: {
          userId: ka.user.id,
          courtId: filler.id,
          startAt: vnInstant(date, "20:00"),
          endAt: vnInstant(date, "21:00"),
          totalPrice: new Prisma.Decimal(100_000),
          status: BookingStatus.CONFIRMED,
          recurringId: recurring.id,
        },
      });
    }
    const a = await clusterA();
    expect((await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00"))).status).toBe(201);
    const res = await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00"));
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: "BOOKING_LIMIT_REACHED",
      message: "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi",
    });
    expect(await countBookings({ courtId: a.s2.id })).toBe(0);
  });

  it("recurring TC-047 (TL-11): đặt lẻ đúng khung một buổi trong chuỗi của mình → ALREADY_BOOKED buổi đó; chồng một phần / KB → BOOKING_CONFLICT", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const a = await clusterA();
    // Chuỗi Thứ Sáu 18:00–19:30 × 4 (13/11, 20/11, 27/11, 04/12) qua API đặt định kỳ
    const series = await request(app)
      .post("/api/recurring-bookings")
      .set("Cookie", ka.cookie)
      .send({ courtId: a.s1.id, ...slot(TOMORROW, "18:00", 90), weeks: 4 });
    expect(series.status).toBe(201);
    const session2 = series.body.data.sessions[1];
    const before = await countBookings({ courtId: a.s1.id });

    const exact = await post(ka.cookie, bookingBody(a.s1.id, "2026-11-20", "18:00", 90));
    expect(exact.status).toBe(409);
    expect(exact.body.error.code).toBe("ALREADY_BOOKED");
    expect(exact.body.error.message).toBe("Bạn đã đặt khung giờ này rồi");
    expect(exact.body.error.details.booking.id).toBe(session2.id);

    const partial = await post(ka.cookie, bookingBody(a.s1.id, "2026-11-20", "18:30", 60));
    expect(partial.status).toBe(409);
    expect(partial.body.error).toEqual(CONFLICT);

    const other = await post(kb.cookie, bookingBody(a.s1.id, "2026-11-20", "18:00", 90));
    expect(other.status).toBe(409);
    expect(other.body.error).toEqual(CONFLICT);
    expect(await countBookings({ courtId: a.s1.id })).toBe(before);
  });

  it("TC-033: đơn huỷ, đã chơi, đang diễn ra, bắt đầu đúng now và đơn của KB không tính", async () => {
    vi.setSystemTime(vnInstant(TODAY, "14:00"));
    const ka = await newCustomer();
    const kb = await newCustomer();
    await seedUpcoming(ka.user.id, 9);
    await seedUpcoming(kb.user.id, 9);
    await seedUpcoming(kb.user.id, 6, TOMORROW);
    const { court } = await clusterZ();
    const row = (start: Date, minutes: number, status: BookingStatus) =>
      createBookingRow({
        userId: ka.user.id,
        courtId: court.id,
        startAt: start,
        endAt: new Date(start.getTime() + minutes * 60_000),
        status,
      });
    await row(vnInstant(TOMORROW, "06:00"), 60, BookingStatus.CANCELLED);
    await row(vnInstant("2026-11-11", "18:00"), 60, BookingStatus.CONFIRMED); // đã chơi xong
    await row(vnInstant(TODAY, "13:30"), 60, BookingStatus.CHECKED_IN); // đang diễn ra
    await row(vnInstant(TODAY, "14:00"), 60, BookingStatus.CONFIRMED); // bắt đầu đúng now
    const a = await clusterA();
    expect((await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00"))).status).toBe(201);
    expect(errorCode(await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00")))).toBe(
      "BOOKING_LIMIT_REACHED",
    );
  });

  it("TC-034: gửi lại đơn thứ 10 → ALREADY_BOOKED (8 trước 8b); huỷ 1 đơn thì đặt tiếp được", async () => {
    const ka = await newCustomer();
    const filler = await seedUpcoming(ka.user.id, 9);
    const a = await clusterA();
    const tenth = bookingBody(a.s1.id, TOMORROW, "18:00");
    expect((await post(ka.cookie, tenth)).status).toBe(201);
    expect(errorCode(await post(ka.cookie, tenth))).toBe("ALREADY_BOOKED");
    expect(errorCode(await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00")))).toBe(
      "BOOKING_LIMIT_REACHED",
    );
    const one = await prisma.booking.findFirstOrThrow({ where: { courtId: filler.id } });
    await prisma.booking.update({
      where: { id: one.id },
      data: { status: BookingStatus.CANCELLED },
    });
    expect((await post(ka.cookie, bookingBody(a.s2.id, TOMORROW, "18:00"))).status).toBe(201);
  });

  it("TC-035: khung có phút chưa có giá → 422 NO_PRICE_RULE; sân chỉ có giá Thứ Năm", async () => {
    const h = await clusterH();
    const ka = await newCustomer();
    for (const [start, minutes] of [
      ["11:00", 60],
      ["10:30", 60],
      ["12:30", 60],
    ] as const) {
      const res = await post(ka.cookie, bookingBody(h.court.id, TOMORROW, start, minutes));
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual({
        code: "NO_PRICE_RULE",
        message: "Sân chưa có giá cho khung giờ này",
      });
    }
    expect(await countBookings({ courtId: h.court.id })).toBe(0);
    const sport = await singleCourtVenue({ rules: [] });
    await setRules(sport.court.id, PB_RULES, [4]);
    expect(errorCode(await post(ka.cookie, bookingBody(sport.court.id, TOMORROW, "16:00")))).toBe(
      "NO_PRICE_RULE",
    );
    expect((await post(ka.cookie, bookingBody(sport.court.id, TODAY, "16:00"))).status).toBe(201);
  });

  it("TC-036: giá đổi sau khi xem → 409 PRICE_CHANGED kèm giá mới, không tạo đơn", async () => {
    const { court } = await singleCourtVenue();
    const ka = await newCustomer();
    const quote = await request(app)
      .get("/api/bookings/quote")
      .query({ courtId: court.id, ...slot(TOMORROW, "18:00") });
    expect(quote.body.data.totalPrice).toBe("300000");
    const put = (price: number) =>
      putDay(admin, court.id, FRI, [
        rule("06:00", "17:00", 200_000),
        rule("17:00", "23:00", price),
      ]);
    expect((await put(350_000)).status).toBe(200);

    const changed = await post(
      ka.cookie,
      bookingBody(court.id, TOMORROW, "18:00", 60, { expectedPrice: "300000" }),
    );
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe("PRICE_CHANGED");
    expect(changed.body.error.message).toBe("Giá sân vừa thay đổi, vui lòng xác nhận lại");
    expect(changed.body.error.details).toEqual({
      totalPrice: "350000",
      breakdown: [{ start: "18:00", end: "19:00", pricePerHour: "350000", amount: "350000" }],
    });
    expect(await countBookings({ courtId: court.id })).toBe(0);

    const ok = await post(
      ka.cookie,
      bookingBody(court.id, TOMORROW, "18:00", 60, { expectedPrice: "350000" }),
    );
    expect(ok.status).toBe(201);
    expect(ok.body.data.totalPrice).toBe("350000");

    // Giá giảm: gửi giá cũ cao hơn vẫn là PRICE_CHANGED (không lặng lẽ tính giá khác)
    expect((await put(250_000)).status).toBe(200);
    const lower = await post(
      ka.cookie,
      bookingBody(court.id, TOMORROW, "20:00", 60, { expectedPrice: "350000" }),
    );
    expect(lower.status).toBe(409);
    expect(lower.body.error.details.totalPrice).toBe("250000");
    // Không gửi expectedPrice → tạo theo giá hiện tại (TL-1)
    const noExpected = await post(ka.cookie, bookingBody(court.id, TOMORROW, "20:00"));
    expect(noExpected.status).toBe(201);
    expect(noExpected.body.data.totalPrice).toBe("250000");
  });
});

describe("4. Thứ tự kiểm tra – 2 lỗi cùng lúc (BR-06)", () => {
  // Sau mỗi ca: không tạo đơn và đơn hợp lệ vào cùng sân trả 201 ngay (khoá đã nhả)
  const expectReleased = async (courtId: number, date = TOMORROW, start = "08:00") => {
    const started = performance.now();
    const res = await post((await newCustomer()).cookie, bookingBody(courtId, date, start));
    expect(res.status).toBe(201);
    expect(performance.now() - started).toBeLessThan(1000);
  };

  it("TC-041: bước 1 trước 2 – ISO sai / sai mốc + 300 phút → 400", async () => {
    const { court } = await clusterZ();
    const ka = await newCustomer();
    const r1 = await post(ka.cookie, {
      courtId: court.id,
      startAt: "2026-11-13T18:00:00",
      endAt: "2026-11-13T23:00:00Z",
    });
    expect(r1.status).toBe(400);
    const s = vnInstant(TOMORROW, "18:15");
    const r2 = await post(ka.cookie, {
      courtId: court.id,
      startAt: s.toISOString(),
      endAt: new Date(s.getTime() + 300 * 60_000).toISOString(),
    });
    expect(r2.status).toBe(400);
  });

  it("TC-042: bước 2 → 3 → 4", async () => {
    const { court } = await clusterZ();
    const ka = await newCustomer();
    expect(
      errorCode(await post(ka.cookie, bookingBody(court.id, "2026-11-11", "08:00", 300))),
    ).toBe("INVALID_DURATION");
    expect(errorCode(await post(ka.cookie, bookingBody(court.id, "2026-11-11", "18:00")))).toBe(
      "PAST_TIME",
    );
    expect(
      errorCode(await post(ka.cookie, bookingBody(court.id, "2026-12-02", "08:00", 300))),
    ).toBe("INVALID_DURATION");
  });

  it("TC-043: bước 3, 4 trước transaction (không cần sân tồn tại / hoạt động)", async () => {
    const ka = await newCustomer();
    const { court } = await singleCourtVenue();
    await prisma.court.update({ where: { id: court.id }, data: { isActive: false } });
    expect(errorCode(await post(ka.cookie, bookingBody(2147483647, "2026-11-11", "18:00")))).toBe(
      "PAST_TIME",
    );
    expect(errorCode(await post(ka.cookie, bookingBody(2147483647, D14, "18:00")))).toBe(
      "OUT_OF_BOOKING_WINDOW",
    );
    expect(errorCode(await post(ka.cookie, bookingBody(court.id, D14, "18:00")))).toBe(
      "OUT_OF_BOOKING_WINDOW",
    );
  });

  it("TC-044: bước 6 → 7 → 8", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer();
    const off = await singleCourtVenue();
    await prisma.court.update({ where: { id: off.court.id }, data: { isActive: false } });
    expect(errorCode(await post(ka.cookie, bookingBody(off.court.id, TOMORROW, "22:30")))).toBe(
      "COURT_UNAVAILABLE",
    );

    const a = await singleCourtVenue();
    await createBookingRow({
      userId: kb.user.id,
      courtId: a.court.id,
      startAt: vnInstant(TOMORROW, "22:00"),
      endAt: vnInstant(TOMORROW, "23:00"),
    });
    expect(errorCode(await post(ka.cookie, bookingBody(a.court.id, TOMORROW, "22:30")))).toBe(
      "OUTSIDE_OPENING_HOURS",
    );
    await expectReleased(a.court.id);

    const b = await singleCourtVenue();
    await createBookingRow({
      userId: kb.user.id,
      courtId: b.court.id,
      startAt: vnInstant(TOMORROW, "18:00"),
      endAt: vnInstant(TOMORROW, "19:00"),
    });
    await prisma.court.update({ where: { id: b.court.id }, data: { isActive: false } });
    expect(errorCode(await post(ka.cookie, bookingBody(b.court.id, TOMORROW, "18:00")))).toBe(
      "COURT_UNAVAILABLE",
    );
  });

  it("TC-045: bước 8 → 8b → 9 → 10", async () => {
    const kb = await newCustomer();
    const full = await newCustomer();
    await seedUpcoming(full.user.id, 9);
    const a = await clusterA();
    // Đơn thứ 10 của khách `full`
    const tenth = bookingBody(a.s2.id, TOMORROW, "08:00");
    expect((await post(full.cookie, tenth)).status).toBe(201);
    await createBookingRow({
      userId: kb.user.id,
      courtId: a.s1.id,
      startAt: vnInstant(TOMORROW, "18:00"),
      endAt: vnInstant(TOMORROW, "19:00"),
    });
    // (a) đủ 10 đơn + trùng đơn KB → BOOKING_CONFLICT
    expect(errorCode(await post(full.cookie, bookingBody(a.s1.id, TOMORROW, "18:00")))).toBe(
      "BOOKING_CONFLICT",
    );
    // (b) đủ 10 đơn, gửi lại đúng đơn thứ 10 → ALREADY_BOOKED
    expect(errorCode(await post(full.cookie, tenth))).toBe("ALREADY_BOOKED");
    // (c) đủ 10 đơn + sân thiếu giá → BOOKING_LIMIT_REACHED
    const h = await clusterH();
    expect(errorCode(await post(full.cookie, bookingBody(h.court.id, TOMORROW, "11:00")))).toBe(
      "BOOKING_LIMIT_REACHED",
    );
    // (d) 0 đơn + thiếu giá + expectedPrice sai → NO_PRICE_RULE
    const ka = await newCustomer();
    const withPrice = (courtId: number, start: string) =>
      bookingBody(courtId, TOMORROW, start, 60, { expectedPrice: "1" });
    expect(errorCode(await post(ka.cookie, withPrice(h.court.id, "11:00")))).toBe("NO_PRICE_RULE");
    // (e) trùng đơn KB + expectedPrice sai → BOOKING_CONFLICT
    expect(errorCode(await post(ka.cookie, withPrice(a.s1.id, "18:00")))).toBe("BOOKING_CONFLICT");
    // (f) đơn của chính KA + expectedPrice sai → ALREADY_BOOKED
    expect((await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "20:00"))).status).toBe(201);
    expect(errorCode(await post(ka.cookie, withPrice(a.s1.id, "20:00")))).toBe("ALREADY_BOOKED");
    await expectReleased(h.court.id, TOMORROW, "08:00");
  });

  it("TC-046: giờ mở cửa đọc lại mỗi lần (Quản lý đổi 07:00 → câu báo giờ mới)", async () => {
    const { venue, court } = await singleCourtVenue();
    const put = await request(app).put(`/api/admin/venues/${venue.id}`).set("Cookie", admin).send({
      name: venue.name,
      slug: venue.slug,
      address: venue.address,
      openTime: "07:00",
      closeTime: "23:00",
    });
    expect(put.status).toBe(200);
    const res = await post((await newCustomer()).cookie, bookingBody(court.id, TOMORROW, "06:00"));
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual(outside("07:00 – 23:00"));
  });
});

describe("5. Rate limit theo tài khoản (TC-040, TC-050)", () => {
  // App riêng: router đặt sân thật với limiter 3 request / tài khoản; trust proxy 1 để đổi IP
  const limitedApp = () => {
    const a = express();
    a.set("trust proxy", 1);
    a.use(express.json({ limit: "100kb" }));
    a.use(cookieParser());
    a.use(
      "/api/bookings",
      createBookingRouter(
        createRateLimiter({ ...BOOKING_LIMIT, limit: 3, keyGenerator: bookingRateKey }),
      ),
    );
    a.use(notFoundHandler);
    a.use(errorHandler);
    return a;
  };
  const send = (
    a: express.Express,
    cookie: string | undefined,
    body: object,
    ip = "203.0.113.7",
  ) => {
    const req = request(a).post("/api/bookings").set("X-Forwarded-For", ip);
    if (cookie) req.set("Cookie", cookie);
    return req.send(body);
  };

  it("TC-050: đếm cả request thất bại, theo tài khoản; 401 / 403 không bị đếm", async () => {
    const limited = limitedApp();
    const { court } = await clusterZ();
    const ka = await newCustomer();
    const kb = await newCustomer();
    expect((await send(limited, ka.cookie, bookingBody(court.id, TOMORROW, "06:00"))).status).toBe(
      201,
    );
    expect(
      (await send(limited, ka.cookie, bookingBody(court.id, "2026-11-11", "06:00"))).status,
    ).toBe(422);
    expect((await send(limited, ka.cookie, { courtId: "abc" })).status).toBe(400);
    const fourth = await send(limited, ka.cookie, bookingBody(court.id, TOMORROW, "08:00"));
    expect(fourth.status).toBe(429);
    expect(fourth.body).toEqual({
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
      },
    });
    expect(await countBookings({ courtId: court.id })).toBe(1);
    // TC-040: đã vượt giới hạn + body sai → 429 (bước 0 trước bước 1)
    expect((await send(limited, ka.cookie, { courtId: "abc" })).status).toBe(429);
    // KB cùng IP không bị chặn chung
    expect((await send(limited, kb.cookie, bookingBody(court.id, TOMORROW, "10:00"))).status).toBe(
      201,
    );
    // KA đổi IP vẫn bị chặn
    expect(
      (await send(limited, ka.cookie, bookingBody(court.id, TOMORROW, "12:00"), "198.51.100.4"))
        .status,
    ).toBe(429);
    // Không cookie luôn 401, NV luôn 403 (limiter đứng sau requireAuth, requireRole)
    for (let i = 0; i < 5; i++) {
      expect(
        (await send(limited, undefined, bookingBody(court.id, TOMORROW, "14:00"))).status,
      ).toBe(401);
      expect((await send(limited, staff, bookingBody(court.id, TOMORROW, "14:00"))).status).toBe(
        403,
      );
    }
  });

  it("TC-040: không cookie + body sai → 401; NV + body sai → 403", async () => {
    const res = await post(undefined, { courtId: "abc" });
    expect(res.status).toBe(401);
    expect((await post(staff, { courtId: "abc" })).status).toBe(403);
  });
});

describe("Migration index (TC-110)", () => {
  type IndexRow = { indexName: string; columnName: string; seq: number | bigint };

  it("bookings có index (user_id, start_at), không còn index (user_id) đơn, khoá ngoại còn", async () => {
    const rows = await prisma.$queryRaw<IndexRow[]>`
      SELECT INDEX_NAME AS indexName, COLUMN_NAME AS columnName, SEQ_IN_INDEX AS seq
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const columns = (name: string) =>
      rows.filter((r) => r.indexName === name).map((r) => r.columnName);
    expect(columns("bookings_user_id_start_at_idx")).toEqual(["user_id", "start_at"]);
    expect(columns("bookings_user_id_idx")).toEqual([]);
    const fk = await prisma.$queryRaw<{ name: string }[]>`
      SELECT CONSTRAINT_NAME AS name FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'bookings_user_id_fkey'`;
    expect(fk).toHaveLength(1);
  });
});

// people TC-075 (AC-07.8, TL-6, ADR-0012): khách đã qua requireAuth rồi bị ngừng hoạt động → câu
// khoá khách (lockActiveCustomer) trả 401 SESSION_EXPIRED, không tạo đơn
describe("Khách ngừng hoạt động (people TC-075)", () => {
  it("service: is_active = false → 401 SESSION_EXPIRED, 0 đơn; HTTP (tv giữ nguyên) → 401 ở requireAuth", async () => {
    const { court } = await singleCourtVenue();
    const kb = await createCustomer();
    await prisma.user.update({ where: { id: kb.user.id }, data: { isActive: false } });
    const input = createBookingSchema.parse(bookingBody(court.id, DAY_AFTER, "10:00"));
    await expect(createBooking(kb.user.id, input)).rejects.toMatchObject({
      status: 401,
      code: "SESSION_EXPIRED",
    });
    const res = await postBookingBody(kb.cookie, bookingBody(court.id, DAY_AFTER, "10:00"));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
    expect(await prisma.booking.count({ where: { userId: kb.user.id } })).toBe(0);
    // Khoá sân đã nhả: khách khác đặt đúng khung đó được ngay
    const other = await createCustomer();
    await expect(createBooking(other.user.id, input)).resolves.toMatchObject({ courtId: court.id });
  });
});

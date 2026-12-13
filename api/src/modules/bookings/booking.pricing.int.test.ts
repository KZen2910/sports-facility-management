import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { customerCookie } from "../../../test/bookingFixtures";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  at,
  copyCourts,
  copyDays,
  insertRules,
  postBooking,
  putDay,
  r,
} from "../../../test/pricingFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createBookingRow,
  createCourt,
  createSport,
  createVenue,
} from "../../../test/venueFixtures";

// Đặt sân dùng bảng giá theo phút qua nhiều khung (design pricing 2.9, BR-07, BR-08, ADR-0005):
// TC-080..TC-091. Cần MySQL test.
// Sau booking: mỗi đơn dùng khách mới (giới hạn 10 đơn sắp tới, BR-14); TC-086, TC-089 đổi kỳ vọng
// theo booking BR-04 (giờ mở cửa kiểm ở bước 7, trước giá ở bước 9) [booking Q-QA-11].

const TUE = 2;
const R = [r("06:00", "17:00", 200_000), r("17:00", "23:00", 300_000)];
const NO_PRICE = { code: "NO_PRICE_RULE", message: "Sân chưa có giá cho khung giờ này" };

const OUTSIDE = (hours: string) => ({
  code: "OUTSIDE_OPENING_HOURS",
  message: `Khung giờ này nằm ngoài giờ mở cửa của sân (${hours})`,
});

let admin = "";
let customerId = 0;

// Sân con mới (chưa có khung giá) trong cụm mới, mặc định 06:00–23:00
const freshCourt = async (hours: { openTime?: string; closeTime?: string } = {}) => {
  const sport = await createSport();
  const venue = await createVenue(hours);
  const court = await createCourt(venue.id, sport.id, { name: "Sân 1", withPrices: false });
  return { sport, venue, court };
};

// Mỗi đơn một khách mới
const book = async (courtId: number, start: string, end: string) =>
  postBooking(await customerCookie(), courtId, start, end);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
  customerId = (await createUser({ role: Role.CUSTOMER })).id;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/bookings – tính giá theo phút qua nhiều khung", () => {
  it("TC-080: Thứ 3 16:00–18:00 qua mốc 17:00 → 500.000", async () => {
    const { court } = await freshCourt();
    expect((await putDay(admin, court.id, TUE, R)).status).toBe(200);
    const res = await book(court.id, at(TUE, 16), at(TUE, 18));
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("500000");
  });

  it("TC-081: 16:30–18:00 (90 phút) → 400.000", async () => {
    const { court } = await freshCourt();
    await putDay(admin, court.id, TUE, R);
    const res = await book(court.id, at(TUE, 16, 30), at(TUE, 18));
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("400000");
  });

  it("TC-082: 18:00–20:00 trong một khung → 600.000", async () => {
    const { court } = await freshCourt();
    await putDay(admin, court.id, TUE, R);
    const res = await book(court.id, at(TUE, 18), at(TUE, 20));
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("600000");
  });

  it("TC-083: 22:00–24:00 tính theo ngày của giờ bắt đầu → 500.000", async () => {
    const { court } = await freshCourt({ openTime: "06:00", closeTime: "24:00" });
    await putDay(admin, court.id, TUE, [r("21:00", "24:00", 250_000)]);
    // Ngày hôm sau đắt hơn nhiều: nếu lấy nhầm ngày của endAt sẽ thấy ngay
    await insertRules(court.id, TUE + 1, [r("00:00", "24:00", 999_000)]);
    const res = await book(court.id, at(TUE, 22), at(TUE, 24));
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("500000");
  });

  it("TC-084: Chủ nhật 00:30–01:30 giờ VN (thứ Bảy theo UTC) dùng giá Chủ nhật", async () => {
    const { court } = await freshCourt({ openTime: "00:00", closeTime: "24:00" });
    await putDay(admin, court.id, 0, [r("00:00", "24:00", 100_000)]);
    await putDay(admin, court.id, 6, [r("00:00", "24:00", 999_000)]);
    const startAt = at(0, 0, 30);
    expect(new Date(startAt).getUTCDay()).toBe(6);
    const res = await book(court.id, startAt, at(0, 1, 30));
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("100000");
  });

  it("TC-085: có phút chưa có giá → 422 NO_PRICE_RULE, không tạo đơn", async () => {
    const a = await freshCourt();
    await putDay(admin, a.court.id, TUE, [r("06:00", "17:00")]);
    const ra = await book(a.court.id, at(TUE, 16), at(TUE, 18));
    expect(ra.status).toBe(422);
    expect(ra.body.error).toMatchObject(NO_PRICE);

    const b = await freshCourt();
    await putDay(admin, b.court.id, TUE, [r("06:00", "10:00"), r("12:00", "23:00")]);
    const rb = await book(b.court.id, at(TUE, 9), at(TUE, 13));
    expect(rb.status).toBe(422);
    expect(rb.body.error).toMatchObject(NO_PRICE);
    expect(
      await prisma.booking.count({ where: { courtId: { in: [a.court.id, b.court.id] } } }),
    ).toBe(0);
  });

  it("TC-086: đơn qua nửa đêm 23:00–01:00 → 422 OUTSIDE_OPENING_HOURS, không 500", async () => {
    // Đổi theo booking BR-04: trước đây 422 NO_PRICE_RULE; nay bước 7 (giờ mở cửa, không cho đơn
    // qua nửa đêm) đứng trước bước 9 (giá) nên trả OUTSIDE_OPENING_HOURS [booking Q-QA-11].
    const { court } = await freshCourt({ openTime: "00:00", closeTime: "24:00" });
    for (let d = 0; d <= 6; d++) await putDay(admin, court.id, d, [r("00:00", "24:00")]);
    const res = await book(court.id, at(TUE, 23), at(TUE, 25));
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject(OUTSIDE("00:00 – 24:00"));
    expect(await prisma.booking.count({ where: { courtId: court.id } })).toBe(0);
  });

  it("TC-087, TC-088: đổi / chép / xoá giá không đổi đơn cũ; đơn mới dùng giá mới", async () => {
    const { court, venue, sport } = await freshCourt();
    await putDay(admin, court.id, TUE, R);
    const created = await book(court.id, at(TUE, 16), at(TUE, 18));
    expect(created.body.data.totalPrice).toBe("500000");
    const bookingId: number = created.body.data.id;
    const original = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });

    const expectUnchanged = async () => {
      const now = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
      expect(now.totalPrice.toString()).toBe("500000");
      expect(now.status).toBe(original.status);
    };

    // P2 đổi giá ngày đó
    const newR = [r("06:00", "17:00", 400_000), r("17:00", "23:00", 600_000)];
    expect((await putDay(admin, court.id, TUE, newR)).status).toBe(200);
    await expectUnchanged();
    // TC-088: đơn mới cùng ngày dùng giá mới
    const later = await book(court.id, at(TUE, 19), at(TUE, 20));
    expect(later.status).toBe(201);
    expect(later.body.data.totalPrice).toBe("600000");

    // P3 chép ngày khác đè lên
    await putDay(admin, court.id, 1, [r("06:00", "23:00", 120_000)]);
    expect((await copyDays(admin, court.id, 1, [TUE])).status).toBe(200);
    await expectUnchanged();

    // P5 chép từ sân khác đè lên
    const other = await createCourt(venue.id, sport.id, { name: "Sân 2", withPrices: false });
    await putDay(admin, other.id, TUE, [r("06:00", "23:00", 80_000)]);
    expect((await copyCourts(admin, other.id, [court.id])).status).toBe(200);
    await expectUnchanged();

    // P2 xoá hết
    expect((await putDay(admin, court.id, TUE, [])).status).toBe(200);
    await expectUnchanged();
  });

  it("TC-089: đặt 05:00–06:00 ở cụm mở 06:00 → 422 OUTSIDE_OPENING_HOURS dù có khung giá", async () => {
    // Đổi theo booking BR-04: trước đây 201 (giá tính từ khung ngoài giờ mở cửa); nay đơn phải nằm
    // trong giờ mở cửa của cụm [booking Q-QA-11]. Khung giá ngoài giờ vẫn không gây 500.
    const { court } = await freshCourt();
    await insertRules(court.id, TUE, [r("05:00", "06:00", 150_000)]);
    const res = await book(court.id, at(TUE, 5), at(TUE, 6));
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject(OUTSIDE("06:00 – 23:00"));
    expect(await prisma.booking.count({ where: { courtId: court.id } })).toBe(0);
  });

  it("TC-090: thứ tự kiểm tra – trạng thái sân → trùng giờ → giá", async () => {
    const off = await freshCourt();
    await prisma.court.update({ where: { id: off.court.id }, data: { isActive: false } });
    const r1 = await book(off.court.id, at(TUE, 18), at(TUE, 19));
    expect(r1.status).toBe(422);
    expect(r1.body.error.code).toBe("COURT_UNAVAILABLE");

    const busy = await freshCourt();
    await createBookingRow({
      userId: customerId,
      courtId: busy.court.id,
      startAt: new Date(at(TUE, 18)),
      endAt: new Date(at(TUE, 19)),
      status: BookingStatus.CONFIRMED,
    });
    const r2 = await book(busy.court.id, at(TUE, 18), at(TUE, 19));
    expect(r2.status).toBe(409);
    expect(r2.body.error.code).toBe("BOOKING_CONFLICT");
  });

  it("TC-091: giá trong body bị bỏ qua, server tự tính", async () => {
    const { court } = await freshCourt();
    await putDay(admin, court.id, TUE, R);
    const res = await request(app)
      .post("/api/bookings")
      .set("Cookie", await customerCookie())
      .send({
        courtId: court.id,
        startAt: at(TUE, 16),
        endAt: at(TUE, 18),
        totalPrice: 1,
        pricePerHour: 1,
      });
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("500000");
  });
});

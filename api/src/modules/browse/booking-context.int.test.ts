import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { createCustomer, singleCourtVenue, vnInstant } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  createBookingRow,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// GET /api/courts/:id/booking-context (test-cases booking mục 8: TC-090..TC-094, design 2.5).
// Công khai, no-store, một mã 404 cho mọi trường hợp không đặt được. Cần MySQL test.

const context = (id: number | string, cookie?: string) => {
  const req = request(app).get(`/api/courts/${id}/booking-context`);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

const NOT_FOUND = { error: { code: "COURT_NOT_FOUND", message: "Không tìm thấy sân con" } };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("GET /api/courts/:id/booking-context", () => {
  it("TC-090: 200, đúng tập khoá, sân hiển thị cùng cụm sắp theo môn rồi tên (số), giống nhau có / không cookie", async () => {
    const pickleball = await createSport({ name: `QA Pickleball ${uid()}` });
    const badminton = await createSport({ name: `QA Cầu lông ${uid()}` });
    const offSport = await createSport({ name: `QA Môn ngừng ${uid()}`, isActive: false });
    const venue = await createVenue();
    const s2 = await createCourt(venue.id, pickleball.id, { name: "Sân 2", withPrices: false });
    const s10 = await createCourt(venue.id, pickleball.id, { name: "Sân 10", withPrices: false });
    const s1 = await createCourt(venue.id, pickleball.id, { name: "Sân 1", withPrices: false });
    const cl = await createCourt(venue.id, badminton.id, { name: "Sân CL", withPrices: false });
    await createCourt(venue.id, pickleball.id, { name: "Sân ngừng", isActive: false });
    await createCourt(venue.id, offSport.id, { name: "Sân môn ngừng" });

    const anon = await context(s2.id);
    expect(anon.status).toBe(200);
    expect(anon.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(anon.body.data).sort()).toEqual(["courtId", "courts", "venue"]);
    expect(anon.body.data.courtId).toBe(s2.id);
    expect(anon.body.data.venue).toEqual({
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      address: venue.address,
      openTime: "06:00",
      closeTime: "23:00",
    });
    // "QA Cầu lông" đứng trước "QA Pickleball"; "Sân 2" trước "Sân 10"
    expect(anon.body.data.courts).toEqual([
      { id: cl.id, name: "Sân CL", sport: { id: badminton.id, name: badminton.name } },
      { id: s1.id, name: "Sân 1", sport: { id: pickleball.id, name: pickleball.name } },
      { id: s2.id, name: "Sân 2", sport: { id: pickleball.id, name: pickleball.name } },
      { id: s10.id, name: "Sân 10", sport: { id: pickleball.id, name: pickleball.name } },
    ]);
    const withCookie = await context(s2.id, (await createCustomer()).cookie);
    expect(withCookie.body).toEqual(anon.body);
  });

  it("TC-091: không tồn tại / sân, cụm, môn ngừng → cùng 404 COURT_NOT_FOUND, no-store", async () => {
    const offCourt = await singleCourtVenue();
    await prisma.court.update({ where: { id: offCourt.court.id }, data: { isActive: false } });
    const offVenue = await singleCourtVenue();
    await prisma.venue.update({ where: { id: offVenue.venue.id }, data: { isActive: false } });
    const offSport = await singleCourtVenue();
    await prisma.sport.update({ where: { id: offSport.sport.id }, data: { isActive: false } });

    for (const id of [2147483647, offCourt.court.id, offVenue.court.id, offSport.court.id]) {
      const res = await context(id);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  });

  it.each(["abc", "0", "-1", "1.5", "2147483648", "1e1", "0x10", "%20"])(
    "TC-092: :id = %s → 400, không 500",
    async (id) => {
      const res = await context(id);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.headers["cache-control"]).toBe("no-store");
    },
  );

  it("TC-093: không lộ cờ nội bộ, đơn, giá, thông tin người đặt", async () => {
    const { court } = await singleCourtVenue();
    const kb = await createCustomer({ name: "Trần Bảo Mật", phone: "0911222333" });
    await createBookingRow({
      userId: kb.user.id,
      courtId: court.id,
      startAt: vnInstant("2026-11-20", "18:00"),
      endAt: vnInstant("2026-11-20", "19:00"),
    });
    const json = JSON.stringify((await context(court.id)).body);
    for (const leak of [
      "isActive",
      "createdAt",
      "userId",
      "bookings",
      "totalPrice",
      "priceRules",
      kb.user.email,
      "Trần Bảo Mật",
      "0911222333",
    ]) {
      expect(json).not.toContain(leak);
    }
  });

  it("TC-094: giờ mở cửa giữ nguyên chuỗi ('24:00', '05:30')", async () => {
    const late = await singleCourtVenue({ closeTime: "24:00" });
    const early = await singleCourtVenue({ openTime: "05:30", closeTime: "22:00" });
    expect((await context(late.court.id)).body.data.venue.closeTime).toBe("24:00");
    expect((await context(early.court.id)).body.data.venue.openTime).toBe("05:30");
  });
});

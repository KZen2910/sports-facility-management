import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { customerCookie } from "../../../test/bookingFixtures";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  cookieFor,
  createBookingRow,
  createCourt,
  createSport,
  createVenue,
  vnTime,
} from "../../../test/venueFixtures";

// Đặt sân bị ảnh hưởng bởi trạng thái sân con / cụm / môn (TC-150..TC-158) và
// đồng thời (TC-170..TC-176): ADR-0001, ADR-0003, design 2.12, 2.13. Cần MySQL test.
// Hồi quy sau booking (booking TC-070, TC-112): mỗi đơn dùng khách MỚI (giới hạn 10 đơn sắp tới,
// BR-14), khung trong 14 ngày tới, ISO có múi giờ; đơn 201 có status CONFIRMED.

const ROUNDS = 10;
let admin = "";
let customerId = 0;

const UNAVAILABLE = {
  code: "COURT_UNAVAILABLE",
  message: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
};

// Khách đặt sân con courtId ngày mai (giờ VN) từ `hour` trong 1 giờ. Không truyền cookie → khách mới.
const postBooking = async (courtId: number, hour = 18, cookie?: string, day = 1) =>
  request(app)
    .post("/api/bookings")
    .set("Cookie", cookie ?? (await customerCookie()))
    .send({
      courtId,
      startAt: vnTime(day, hour).toISOString(),
      endAt: vnTime(day, hour + 1).toISOString(),
    });

const adminCall = (method: "patch" | "put", path: string, body: object) =>
  request(app)[method](path).set("Cookie", admin).send(body);

// Sân con mới trong cụm mới, cùng môn mới; tất cả đang hoạt động, có bảng giá cả ngày.
const freshCourt = async (opts: { courtActive?: boolean; closeTime?: string } = {}) => {
  const sport = await createSport();
  const venue = await createVenue(opts.closeTime ? { closeTime: opts.closeTime } : {});
  const court = await createCourt(venue.id, sport.id, { isActive: opts.courtActive ?? true });
  return { sport, venue, court };
};

const bookingCount = (courtId: number) =>
  prisma.booking.count({ where: { courtId, status: { not: BookingStatus.CANCELLED } } });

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

describe("POST /api/bookings – sân nhận đơn (BR-08)", () => {
  it("TC-150: sân, cụm, môn đều hoạt động → 201", async () => {
    const { court } = await freshCourt();
    const res = await postBooking(court.id);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      courtId: court.id,
      totalPrice: "100000",
      status: "CONFIRMED",
    });
  });

  it("TC-090: bảng giá kết thúc 24:00 vẫn tính được giá cho ca 23:00–24:00", async () => {
    // Cụm mở tới 24:00: từ booking BR-04, đơn phải nằm trong giờ mở cửa (cụm mặc định đóng 23:00)
    const { court } = await freshCourt({ closeTime: "24:00" });
    const res = await postBooking(court.id, 23);
    expect(res.status).toBe(201);
    expect(res.body.data.totalPrice).toBe("100000");
  });

  it("TC-151: sân con ngừng (qua PATCH) → 422, không tạo đơn", async () => {
    const { court } = await freshCourt();
    expect(
      (await adminCall("patch", `/api/admin/courts/${court.id}/status`, { isActive: false }))
        .status,
    ).toBe(200);
    const res = await postBooking(court.id);
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual(UNAVAILABLE);
    expect(await bookingCount(court.id)).toBe(0);
  });

  it("TC-152: cụm ngừng → 422", async () => {
    const { venue, court } = await freshCourt();
    await adminCall("patch", `/api/admin/venues/${venue.id}/status`, { isActive: false });
    expect((await postBooking(court.id)).body.error).toEqual(UNAVAILABLE);
  });

  it("TC-153: môn ngừng → 422", async () => {
    const { sport, court } = await freshCourt();
    await adminCall("patch", `/api/admin/sports/${sport.id}/status`, { isActive: false });
    expect((await postBooking(court.id)).body.error).toEqual(UNAVAILABLE);
  });

  it("TC-154: sân không tồn tại → 404 NOT_FOUND", async () => {
    const res = await postBooking(999999);
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "NOT_FOUND", message: "Sân không tồn tại" });
  });

  it("TC-155: ngừng rồi mở lại cụm → sân con giữ trạng thái riêng", async () => {
    const sport = await createSport();
    const venue = await createVenue();
    const s1 = await createCourt(venue.id, sport.id, { name: "Sân 1" });
    const s2 = await createCourt(venue.id, sport.id, { name: "Sân 2", isActive: false });
    await adminCall("patch", `/api/admin/venues/${venue.id}/status`, { isActive: false });
    await adminCall("patch", `/api/admin/venues/${venue.id}/status`, { isActive: true });
    expect((await postBooking(s1.id)).status).toBe(201);
    const r2 = await postBooking(s2.id);
    expect(r2.status).toBe(422);
    expect(r2.body.error.code).toBe("COURT_UNAVAILABLE");
  });

  it("TC-156: mở lại sân con → đặt được", async () => {
    const { court } = await freshCourt({ courtActive: false });
    await adminCall("patch", `/api/admin/courts/${court.id}/status`, { isActive: true });
    expect((await postBooking(court.id)).status).toBe(201);
  });

  it("TC-157: sân ngừng có đơn trùng giờ → 422 (kiểm trạng thái trước trùng giờ)", async () => {
    const { court } = await freshCourt();
    await createBookingRow({
      userId: customerId,
      courtId: court.id,
      startAt: vnTime(1, 18),
      endAt: vnTime(1, 19),
    });
    await prisma.court.update({ where: { id: court.id }, data: { isActive: false } });
    expect((await postBooking(court.id)).status).toBe(422);
  });

  it("TC-158: ngừng cụm, sân con, môn không đổi đơn cũ", async () => {
    const { sport, venue, court } = await freshCourt();
    const b1 = await createBookingRow({
      userId: customerId,
      courtId: court.id,
      startAt: vnTime(1, 18),
      endAt: vnTime(1, 19),
    });
    const b2 = await createBookingRow({
      userId: customerId,
      courtId: court.id,
      startAt: vnTime(2, 18),
      endAt: vnTime(2, 19),
      status: BookingStatus.PENDING,
    });
    await adminCall("patch", `/api/admin/venues/${venue.id}/status`, { isActive: false });
    await adminCall("patch", `/api/admin/courts/${court.id}/status`, { isActive: false });
    await adminCall("patch", `/api/admin/sports/${sport.id}/status`, { isActive: false });
    expect(await prisma.booking.findUnique({ where: { id: b1.id } })).toEqual(b1);
    expect(await prisma.booking.findUnique({ where: { id: b2.id } })).toEqual(b2);
  });
});

describe("Đồng thời", () => {
  it(`TC-170: 2 khách đặt cùng sân cùng giờ song song → 1 × 201, 1 × 409 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await freshCourt();
      const [c1, c2] = [await customerCookie(), await customerCookie()];
      const results = await Promise.all([
        postBooking(court.id, 18, c1),
        postBooking(court.id, 18, c2),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe("BOOKING_CONFLICT");
      expect(await bookingCount(court.id)).toBe(1);
    }
  });

  it("TC-171: 4 sân khác nhau cùng cụm, cùng môn, cùng giờ → cả 4 × 201", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const sport = await createSport();
      const venue = await createVenue();
      const courts = [];
      for (let k = 0; k < 4; k++)
        courts.push(await createCourt(venue.id, sport.id, { name: `Sân ${k}` }));
      const cookies = await Promise.all(courts.map(() => customerCookie()));
      const results = await Promise.all(courts.map((c, k) => postBooking(c.id, 18, cookies[k])));
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    }
  });

  it("TC-172: đặt sân song song với ngừng sân con → không 500, sau đó luôn 422", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { venue, court } = await freshCourt();
      const cookie = await customerCookie();
      const [booking, patch] = await Promise.all([
        postBooking(court.id, 18, cookie),
        adminCall("patch", `/api/admin/courts/${court.id}/status`, { isActive: false }),
      ]);
      expect(patch.status).toBe(200);
      expect([201, 422]).toContain(booking.status);
      if (booking.status === 201) {
        const detail = await request(app).get(`/api/admin/venues/${venue.id}`).set("Cookie", admin);
        expect(detail.body.data.upcomingBookingCount).toBe(1);
      }
      expect((await postBooking(court.id, 20)).status).toBe(422);
    }
  });

  it("TC-173: đặt 2 sân con song song với ngừng cụm → không 500 / deadlock, sau đó 422", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const sport = await createSport();
      const venue = await createVenue();
      const a = await createCourt(venue.id, sport.id, { name: "Sân A" });
      const b = await createCourt(venue.id, sport.id, { name: "Sân B" });
      const [ca, cb] = [await customerCookie(), await customerCookie()];
      const [ra, rb, patch] = await Promise.all([
        postBooking(a.id, 18, ca),
        postBooking(b.id, 18, cb),
        adminCall("patch", `/api/admin/venues/${venue.id}/status`, { isActive: false }),
      ]);
      expect(patch.status).toBe(200);
      expect([201, 422]).toContain(ra.status);
      expect([201, 422]).toContain(rb.status);
      expect((await postBooking(a.id, 20)).status).toBe(422);
      expect((await postBooking(b.id, 20)).status).toBe(422);
    }
  });

  it("TC-174: đặt sân song song với ngừng môn → không 500, sau đó 422", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, court } = await freshCourt();
      const cookie = await customerCookie();
      const [booking, patch] = await Promise.all([
        postBooking(court.id, 18, cookie),
        adminCall("patch", `/api/admin/sports/${sport.id}/status`, { isActive: false }),
      ]);
      expect(patch.status).toBe(200);
      expect([201, 422]).toContain(booking.status);
      expect((await postBooking(court.id, 20)).status).toBe(422);
    }
  });

  it("TC-175: đổi môn song song với đặt sân → chỉ 2 kết quả hợp lệ", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, court } = await freshCourt();
      const newSport = await createSport();
      const cookie = await customerCookie();
      const [booking, put] = await Promise.all([
        postBooking(court.id, 18, cookie),
        adminCall("put", `/api/admin/courts/${court.id}`, {
          name: court.name,
          sportId: newSport.id,
        }),
      ]);
      expect(booking.status).toBe(201);
      const row = await prisma.court.findUnique({ where: { id: court.id } });
      if (put.status === 409) {
        // Đơn tạo trước → không đổi được môn
        expect(put.body.error.code).toBe("COURT_HAS_BOOKINGS");
        expect(row?.sportId).toBe(sport.id);
      } else {
        // Đổi môn trước, đơn tạo sau trên môn mới
        expect(put.status).toBe(200);
        expect(row?.sportId).toBe(newSport.id);
      }
      expect(await bookingCount(court.id)).toBe(1);
    }
  });

  it("TC-176: lệnh ngừng cụm chờ khoá FOR SHARE của đơn đang chạy", async () => {
    const venue = await createVenue();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let lockAcquired: () => void = () => undefined;
    const acquired = new Promise<void>((resolve) => {
      lockAcquired = resolve;
    });

    // Giả lập đơn đang chạy: giữ khoá chia sẻ trên dòng cụm
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM venues WHERE id = ${venue.id} FOR SHARE`;
        lockAcquired();
        await gate;
      },
      { timeout: 15_000 },
    );
    await acquired;

    let done = false;
    const patch = adminCall("patch", `/api/admin/venues/${venue.id}/status`, {
      isActive: false,
    }).then((res) => {
      done = true;
      return res;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(done).toBe(false);

    release();
    await holder;
    const res = await patch;
    expect(res.status).toBe(200);
    expect((await prisma.venue.findUnique({ where: { id: venue.id } }))?.isActive).toBe(false);
  });
});

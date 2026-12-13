import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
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

// Test tích hợp sân con: TC-100, TC-103..TC-123 (US-05, BR-11, Q-QA-06).

let admin = "";
let customerId = 0;
let sportId = 0;
let sportName = "";

const api = {
  create: (venueId: number, body: object) =>
    request(app).post(`/api/admin/venues/${venueId}/courts`).set("Cookie", admin).send(body),
  update: (id: number, body: object) =>
    request(app).put(`/api/admin/courts/${id}`).set("Cookie", admin).send(body),
  status: (id: number, body: object) =>
    request(app).patch(`/api/admin/courts/${id}/status`).set("Cookie", admin).send(body),
};

const book = (courtId: number, day: number, status: BookingStatus = BookingStatus.CONFIRMED) =>
  createBookingRow({
    userId: customerId,
    courtId,
    startAt: vnTime(day, 18),
    endAt: vnTime(day, 19),
    status,
  });

const NAME_TAKEN = { code: "COURT_NAME_TAKEN", message: "Tên sân con đã có trong cụm sân này" };
const HAS_BOOKINGS = {
  code: "COURT_HAS_BOOKINGS",
  message: "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới",
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
  customerId = (await createUser({ role: Role.CUSTOMER })).id;
  const sport = await createSport();
  sportId = sport.id;
  sportName = sport.name;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/admin/venues/:id/courts", () => {
  it("TC-100: 201 CourtItem, xuất hiện trong chi tiết cụm", async () => {
    const v = await createVenue();
    const res = await api.create(v.id, { name: "Sân 3", sportId });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      id: expect.any(Number),
      name: "Sân 3",
      isActive: true,
      sport: { id: sportId, name: sportName, isActive: true },
      venueActive: true,
      bookable: true,
      upcomingBookingCount: 0,
      hasBookings: false,
    });
    const detail = await request(app).get(`/api/admin/venues/${v.id}`).set("Cookie", admin);
    expect(detail.body.data.courts.map((c: { name: string }) => c.name)).toEqual(["Sân 3"]);
  });

  it("TC-103 / TC-104: môn không tồn tại / đang ngừng → 422, không tạo", async () => {
    const v = await createVenue();
    const inactive = await createSport({ isActive: false });
    const r1 = await api.create(v.id, { name: "Sân 1", sportId: 999999 });
    expect(r1.status).toBe(422);
    expect(r1.body.error.code).toBe("INVALID_SPORT");
    const r2 = await api.create(v.id, { name: "Sân 1", sportId: inactive.id });
    expect(r2.status).toBe(422);
    expect(r2.body.error).toEqual({
      code: "SPORT_INACTIVE",
      message: "Môn này đang ngừng hoạt động",
    });
    expect(await prisma.court.count({ where: { venueId: v.id } })).toBe(0);
  });

  it("TC-105: cụm không tồn tại → 404", async () => {
    const res = await api.create(999999, { name: "Sân 1", sportId });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("VENUE_NOT_FOUND");
  });

  it("TC-106: cụm đang ngừng vẫn thêm được, bookable false (Q-QA-06)", async () => {
    const v = await createVenue({ isActive: false });
    const res = await api.create(v.id, { name: "Sân 1", sportId });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ isActive: true, venueActive: false, bookable: false });
  });

  it("TC-107 / TC-108: trùng tên trong cụm (hoa thường, khoảng trắng, không dấu) → 409", async () => {
    const v = await createVenue();
    await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    for (const name of ["Sân 1", "sân 1", "SÂN 1", "  Sân 1  ", "San 1"]) {
      const res = await api.create(v.id, { name, sportId });
      expect(res.status, name).toBe(409);
      expect(res.body.error).toEqual(NAME_TAKEN);
    }
  });

  it("TC-109: cụm khác được có 'Sân 1'", async () => {
    const a = await createVenue();
    const b = await createVenue();
    await createCourt(a.id, sportId, { name: "Sân 1", withPrices: false });
    expect((await api.create(b.id, { name: "Sân 1", sportId })).status).toBe(201);
  });

  it("TC-110: song song 'Sân 9' và 'sân 9' → 1 × 201, 1 × 409", async () => {
    const v = await createVenue();
    const results = await Promise.all([
      api.create(v.id, { name: "Sân 9", sportId }),
      api.create(v.id, { name: "sân 9", sportId }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.court.count({ where: { venueId: v.id } })).toBe(1);
  });
});

describe("PUT /api/admin/courts/:id", () => {
  it("TC-111: đổi tên", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const res = await api.update(c.id, { name: "Sân VIP", sportId });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Sân VIP");
  });

  it("TC-112: đổi tên trùng sân khác → 409; đổi hoa thường chính mình → 200", async () => {
    const v = await createVenue();
    const s1 = await createCourt(v.id, sportId, { name: "Sân 1", withPrices: false });
    const s2 = await createCourt(v.id, sportId, { name: "Sân 2", withPrices: false });
    const r1 = await api.update(s2.id, { name: "sân 1", sportId });
    expect(r1.status).toBe(409);
    expect(r1.body.error).toEqual(NAME_TAKEN);
    expect((await prisma.court.findUnique({ where: { id: s2.id } }))?.name).toBe("Sân 2");
    const r2 = await api.update(s1.id, { name: "SÂN 1", sportId });
    expect(r2.status).toBe(200);
  });

  it("TC-113: chưa có đơn → đổi môn được", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const other = await createSport();
    const res = await api.update(c.id, { name: c.name, sportId: other.id });
    expect(res.status).toBe(200);
    expect(res.body.data.sport.id).toBe(other.id);
  });

  it("TC-114 / TC-115: có đơn chưa huỷ (sắp tới hoặc đã qua) → 409, DB không đổi", async () => {
    const v = await createVenue();
    const other = await createSport();
    const c1 = await createCourt(v.id, sportId, { withPrices: false });
    const c2 = await createCourt(v.id, sportId, { withPrices: false });
    await book(c1.id, 1);
    await book(c2.id, -1, BookingStatus.CHECKED_IN);
    for (const c of [c1, c2]) {
      const res = await api.update(c.id, { name: "Tên mới", sportId: other.id });
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual(HAS_BOOKINGS);
      expect(await prisma.court.findUnique({ where: { id: c.id } })).toEqual(c);
    }
  });

  it("TC-116: chỉ có đơn CANCELLED → 200", async () => {
    const v = await createVenue();
    const other = await createSport();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    await book(c.id, 1, BookingStatus.CANCELLED);
    expect((await api.update(c.id, { name: c.name, sportId: other.id })).status).toBe(200);
  });

  it("TC-117: đổi sang môn ngừng / không tồn tại → 422, không đổi", async () => {
    const v = await createVenue();
    const inactive = await createSport({ isActive: false });
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const r1 = await api.update(c.id, { name: "x", sportId: inactive.id });
    expect(r1.body.error.code).toBe("SPORT_INACTIVE");
    const r2 = await api.update(c.id, { name: "x", sportId: 999999 });
    expect(r2.body.error.code).toBe("INVALID_SPORT");
    expect(await prisma.court.findUnique({ where: { id: c.id } })).toEqual(c);
  });

  it("TC-118: môn hiện tại đã ngừng, chỉ đổi tên → 200", async () => {
    const v = await createVenue();
    const s = await createSport();
    const c = await createCourt(v.id, s.id, { withPrices: false });
    await prisma.sport.update({ where: { id: s.id }, data: { isActive: false } });
    const res = await api.update(c.id, { name: "Sân đổi tên", sportId: s.id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Sân đổi tên", bookable: false });
  });

  it("TC-119: không tồn tại → 404", async () => {
    const res = await api.update(999999, { name: "x", sportId });
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "COURT_NOT_FOUND", message: "Không tìm thấy sân con" });
  });

  it("TC-120: bỏ venueId, isActive trong body", async () => {
    const v = await createVenue();
    const other = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const res = await api.update(c.id, {
      name: c.name,
      sportId,
      venueId: other.id,
      isActive: false,
    });
    expect(res.status).toBe(200);
    const row = await prisma.court.findUnique({ where: { id: c.id } });
    expect(row).toMatchObject({ venueId: v.id, isActive: true });
  });
});

describe("PATCH /api/admin/courts/:id/status", () => {
  it("TC-121: ngừng sân con, đếm đơn sắp tới, đơn giữ nguyên", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const bookings = [await book(c.id, 1), await book(c.id, 2), await book(c.id, -1)];
    const res = await api.status(c.id, { isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id: c.id,
      isActive: false,
      upcomingBookingCount: 2,
      venueActive: true,
      sportActive: true,
      bookable: false,
    });
    for (const b of bookings) {
      expect(await prisma.booking.findUnique({ where: { id: b.id } })).toEqual(b);
    }
  });

  it("TC-122: mở lại, idempotent, sân thuộc cụm ngừng", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { isActive: false, withPrices: false });
    const r1 = await api.status(c.id, { isActive: true });
    expect(r1.body.data).toMatchObject({ isActive: true, bookable: true });
    expect((await api.status(c.id, { isActive: true })).status).toBe(200);
    const stopped = await createVenue({ isActive: false });
    const c2 = await createCourt(stopped.id, sportId, { withPrices: false });
    const r3 = await api.status(c2.id, { isActive: true });
    expect(r3.status).toBe(200);
    expect(r3.body.data).toMatchObject({ venueActive: false, bookable: false });
  });

  it("Q-QA-06: mở lại sân con khi môn ngừng → 200, bookable false", async () => {
    const v = await createVenue();
    const s = await createSport({ isActive: false });
    const c = await createCourt(v.id, s.id, { isActive: false, withPrices: false });
    const res = await api.status(c.id, { isActive: true });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ isActive: true, sportActive: false, bookable: false });
  });

  it("TC-123: không tồn tại → 404; body sai → 400", async () => {
    const r1 = await api.status(999999, { isActive: false });
    expect(r1.status).toBe(404);
    expect(r1.body.error.code).toBe("COURT_NOT_FOUND");
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    expect((await api.status(c.id, { isActive: "yes" })).status).toBe(400);
  });
});

// Review code Nên sửa 3 / bảo mật L1: kiểm tra môn và tạo / đổi sân con nằm trong cùng transaction,
// dòng môn khoá FOR SHARE. Lệnh ngừng môn commit trước → sân con mới thuộc môn đó bị từ chối.
describe("Thêm / đổi môn sân con song song với ngừng môn", () => {
  const sportStatus = (id: number, isActive: boolean) =>
    request(app).patch(`/api/admin/sports/${id}/status`).set("Cookie", admin).send({ isActive });

  // Giữ lệnh ngừng môn chưa commit (khoá X trên dòng môn), chạy `action`, rồi mới commit.
  const whileStoppingSport = async <T>(id: number, action: () => Promise<T>) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let lockAcquired: () => void = () => undefined;
    const acquired = new Promise<void>((resolve) => {
      lockAcquired = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`UPDATE sports SET is_active = false WHERE id = ${id}`;
        lockAcquired();
        await gate;
      },
      { timeout: 15_000 },
    );
    await acquired;

    let done = false;
    const pending = action().then((res) => {
      done = true;
      return res;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const waitedForLock = !done;
    release();
    await holder;
    return { res: await pending, waitedForLock };
  };

  it("thêm sân con chờ lệnh ngừng môn commit rồi nhận 422 SPORT_INACTIVE", async () => {
    const v = await createVenue();
    const s = await createSport();
    const { res, waitedForLock } = await whileStoppingSport(s.id, () =>
      api.create(v.id, { name: "Sân chờ khoá", sportId: s.id }),
    );
    expect(waitedForLock).toBe(true);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("SPORT_INACTIVE");
    expect(await prisma.court.count({ where: { venueId: v.id } })).toBe(0);
  });

  it("đổi sang môn đang bị ngừng (chưa commit) chờ rồi nhận 422, môn giữ nguyên", async () => {
    const v = await createVenue();
    const c = await createCourt(v.id, sportId, { withPrices: false });
    const s = await createSport();
    const { res, waitedForLock } = await whileStoppingSport(s.id, () =>
      api.update(c.id, { name: c.name, sportId: s.id }),
    );
    expect(waitedForLock).toBe(true);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("SPORT_INACTIVE");
    expect((await prisma.court.findUnique({ where: { id: c.id } }))?.sportId).toBe(sportId);
  });

  it("song song nhiều vòng: 201 (thêm trước khi ngừng) hoặc 422; không có sân con mới sau khi ngừng", async () => {
    for (let round = 0; round < 8; round += 1) {
      const v = await createVenue();
      const s = await createSport();
      const [created, stopped] = await Promise.all([
        api.create(v.id, { name: `Sân ${round}`, sportId: s.id }),
        sportStatus(s.id, false),
      ]);
      expect(stopped.status).toBe(200);
      expect([201, 422]).toContain(created.status);
      const courts = await prisma.court.count({ where: { venueId: v.id } });
      if (created.status === 201) {
        expect(courts).toBe(1);
      } else {
        expect(created.body.error.code).toBe("SPORT_INACTIVE");
        expect(courts).toBe(0);
      }
      // Sau khi lệnh ngừng đã commit: thêm tiếp luôn bị từ chối
      const after = await api.create(v.id, { name: `Sân sau ${round}`, sportId: s.id });
      expect(after.status).toBe(422);
      expect(after.body.error.code).toBe("SPORT_INACTIVE");
      expect(await prisma.court.count({ where: { venueId: v.id } })).toBe(courts);
    }
  });
});

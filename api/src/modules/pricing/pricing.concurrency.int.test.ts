import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { LOCK_WAIT_TIMEOUT_SECONDS, prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { customerCookie } from "../../../test/bookingFixtures";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  at,
  copyCourts,
  copyDays,
  dayRules,
  deferred,
  insertRules,
  postBooking,
  putDay,
  r,
  type RuleBody,
  rulesOf,
  sleep,
} from "../../../test/pricingFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
} from "../../../test/venueFixtures";
import { findOverlap, toSlot } from "./pricing.calc";
import { logger } from "../../lib/logger";

// Đồng thời (ADR-0001, ADR-0005, design 2.4, 2.8, 2.9, 2.12): TC-100..TC-106 và các ca deadlock
// của 2.12. Mỗi ca lặp ROUNDS vòng. 500 / 503 / deadlock ở bất kỳ vòng nào = Fail; số lần
// withDeadlockRetry phải thử lại kỳ vọng 0 (retry chỉ là lưới an toàn). Cần MySQL test.

const ROUNDS = 10;
const TUE = 2;
const R = [r("06:00", "17:00", 200_000), r("17:00", "23:00", 300_000)];
const R2 = [r("06:00", "12:00", 150_000), r("12:00", "23:00", 250_000)];
const RX = [r("06:00", "17:00", 400_000), r("17:00", "23:00", 600_000)];

let admin = "";

const freshVenue = async () => {
  const sport = await createSport();
  const venue = await createVenue();
  return { sport, venue };
};

const courtsIn = async (venueId: number, sportId: number, n: number) => {
  const courts = [];
  for (let i = 0; i < n; i++)
    courts.push(await createCourt(venueId, sportId, { name: `Sân ${i + 1}`, withPrices: false }));
  return courts;
};

const noOverlapEachDay = async (courtId: number) => {
  for (let d = 0; d <= 6; d++) {
    expect(findOverlap((await dayRules(courtId, d)).map(toSlot))).toBeNull();
  }
};

const stripCourt = (rows: Awaited<ReturnType<typeof rulesOf>>) =>
  rows.map(({ courtId: _c, ...rest }) => rest);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
});

beforeEach(() => resetDeadlockRetryCount());
afterEach(() => {
  // Thứ tự khoá đúng thì không bao giờ phải thử lại (design 2.12)
  expect(getDeadlockRetryCount()).toBe(0);
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("Lưu giá song song", () => {
  it(`TC-100: 2 admin lưu cùng ngày (trống rồi đã có khung) → đúng một danh sách, không chồng (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [court] = await courtsIn(venue.id, sport.id, 1);
      const id = court!.id;
      for (const prefill of [false, true]) {
        if (prefill) await insertRules(id, 3, [r("06:00", "23:00", 99_000)]);
        const day = prefill ? 3 : 1;
        const [a, b] = await Promise.all([putDay(admin, id, day, R), putDay(admin, id, day, R2)]);
        expect([a.status, b.status]).toEqual([200, 200]);
        const saved = await dayRules(id, day);
        expect([R, R2]).toContainEqual(saved);
        expect(findOverlap(saved.map(toSlot))).toBeNull();
      }
    }
  });

  it(`TC-101: bấm Lưu 2 lần cùng body → DB đúng 2 dòng (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [court] = await courtsIn(venue.id, sport.id, 1);
      const results = await Promise.all([
        putDay(admin, court!.id, 1, R),
        putDay(admin, court!.id, 1, R),
      ]);
      expect(results.map((x) => x.status)).toEqual([200, 200]);
      expect(await dayRules(court!.id, 1)).toEqual(R);
    }
  });

  it(`TC-106: lưu ngày song song sao chép ngày cùng sân → ngày đích bằng một trong hai bản (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [court] = await courtsIn(venue.id, sport.id, 1);
      const id = court!.id;
      await insertRules(id, 1, R);
      const [put, copy] = await Promise.all([
        putDay(admin, id, 2, R2),
        copyDays(admin, id, 1, [2]),
      ]);
      expect([put.status, copy.status]).toEqual([200, 200]);
      const saved = await dayRules(id, 2);
      expect([R, R2]).toContainEqual(saved);
    }
  });

  it(`2.12: lưu ngày cho 2 sân khác nhau chưa có khung (khe liền nhau) → không deadlock (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      // Sân 1, 2 trống; Sân 3 có khung → bản ghi kế tiếp trong index thuộc sân khác
      const [c1, c2, c3] = await courtsIn(venue.id, sport.id, 3);
      await insertRules(c3!.id, 1, R);
      const results = await Promise.all([
        putDay(admin, c1!.id, 1, R),
        putDay(admin, c2!.id, 1, R2),
        putDay(admin, c1!.id, 2, R2),
        putDay(admin, c2!.id, 2, R),
      ]);
      expect(results.map((x) => x.status)).toEqual([200, 200, 200, 200]);
      expect(await dayRules(c1!.id, 1)).toEqual(R);
      expect(await dayRules(c2!.id, 1)).toEqual(R2);
    }
  });
});

describe("Sao chép sang sân khác song song", () => {
  it(`TC-104: 2 copy-courts tập đích giao nhau → không deadlock, 3 sân giống nhau (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [a, b, c] = await courtsIn(venue.id, sport.id, 3);
      for (const d of [1, 2, 3]) await insertRules(a!.id, d, R);
      for (const d of [4, 5]) await insertRules(b!.id, d, R2);
      const [x, y] = await Promise.all([
        copyCourts(admin, a!.id, [b!.id, c!.id]),
        copyCourts(admin, b!.id, [a!.id, c!.id]),
      ]);
      expect([x.status, y.status]).toEqual([200, 200]);
      const ra = stripCourt(await rulesOf([a!.id]));
      expect(stripCourt(await rulesOf([b!.id]))).toEqual(ra);
      expect(stripCourt(await rulesOf([c!.id]))).toEqual(ra);
      for (const court of [a!, b!, c!]) await noOverlapEachDay(court.id);
    }
  });

  it(`2.12: 2 copy-courts sang các sân chưa có khung, id liền nhau → không deadlock (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [x, y, t1, t2, t3, t4, tail] = await courtsIn(venue.id, sport.id, 7);
      await insertRules(x!.id, 1, R);
      await insertRules(y!.id, 1, R2);
      await insertRules(tail!.id, 1, R);
      const results = await Promise.all([
        copyCourts(admin, x!.id, [t1!.id, t3!.id]),
        copyCourts(admin, y!.id, [t2!.id, t4!.id]),
        putDay(admin, tail!.id, 2, R2),
      ]);
      expect(results.map((res) => res.status)).toEqual([200, 200, 200]);
      expect(await dayRules(t1!.id, 1)).toEqual(R);
      expect(await dayRules(t4!.id, 1)).toEqual(R2);
    }
  });

  it(`2.12: copy-courts + đặt sân + sửa giờ cụm cùng lúc → không 500 / 503 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [a, b] = await courtsIn(venue.id, sport.id, 2);
      await insertRules(a!.id, TUE, R);
      await insertRules(b!.id, TUE, R);
      const customer = await customerCookie(); // khách mới: giới hạn 10 đơn sắp tới (booking BR-14)
      const [copy, booking, hours] = await Promise.all([
        copyCourts(admin, a!.id, [b!.id]),
        postBooking(customer, b!.id, at(TUE, 16), at(TUE, 18)),
        request(app).put(`/api/admin/venues/${venue.id}`).set("Cookie", admin).send({
          name: venue.name,
          slug: venue.slug,
          address: venue.address,
          openTime: "05:00",
          closeTime: "23:30",
        }),
      ]);
      expect(copy.status).toBe(200);
      expect(booking.status).toBe(201);
      expect(booking.body.data.totalPrice).toBe("500000");
      expect(hours.status).toBe(200);
    }
  });
});

describe("Đặt sân song song đổi giá", () => {
  it(`TC-102: đặt sân song song lưu giá → giá cũ hoặc giá mới, không trộn (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [court] = await courtsIn(venue.id, sport.id, 1);
      await insertRules(court!.id, TUE, R);
      const customer = await customerCookie(); // khách mới: giới hạn 10 đơn sắp tới (booking BR-14)
      const [booking, put] = await Promise.all([
        postBooking(customer, court!.id, at(TUE, 16), at(TUE, 18)),
        putDay(admin, court!.id, TUE, RX),
      ]);
      expect(put.status).toBe(200);
      expect(booking.status).toBe(201);
      expect(["500000", "1000000"]).toContain(booking.body.data.totalPrice);
    }
  });

  it(`TC-105: copy-courts song song đặt sân đích → giá cũ của đích hoặc giá nguồn (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { sport, venue } = await freshVenue();
      const [a, b] = await courtsIn(venue.id, sport.id, 2);
      await insertRules(a!.id, TUE, [r("06:00", "23:00", 400_000)]);
      await insertRules(b!.id, TUE, R);
      const customer = await customerCookie(); // khách mới: giới hạn 10 đơn sắp tới (booking BR-14)
      const [copy, booking] = await Promise.all([
        copyCourts(admin, a!.id, [b!.id]),
        postBooking(customer, b!.id, at(TUE, 16), at(TUE, 18)),
      ]);
      expect(copy.status).toBe(200);
      expect(booking.status).toBe(201);
      expect(["500000", "800000"]).toContain(booking.body.data.totalPrice);
    }
  });

  it("TC-103: ép thứ tự – lệnh ghi giá và đơn đặt chờ khoá dòng sân, đơn dùng giá mới đã commit", async () => {
    const { sport, venue } = await freshVenue();
    const [court] = await courtsIn(venue.id, sport.id, 1);
    const id = court!.id;
    await insertRules(id, TUE, R);

    // (1) Transaction test giữ FOR UPDATE dòng sân → PUT phải chờ
    const held = deferred();
    const release = deferred();
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${id} FOR UPDATE`;
        held.resolve();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await held.promise;
    let putDone = false;
    const put = putDay(admin, id, TUE, R2).then((res) => {
      putDone = true;
      return res;
    });
    await sleep(300);
    expect(putDone).toBe(false);
    release.resolve();
    await holder;
    expect((await put).status).toBe(200);

    // (2) Giữ khoá, gửi đơn; trong lúc đơn chờ, transaction test thay bảng giá rồi commit
    const held2 = deferred();
    const bookingSent = deferred();
    const holder2 = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${id} FOR UPDATE`;
        held2.resolve();
        await bookingSent.promise;
        await sleep(300);
        const ids = (
          await tx.priceRule.findMany({
            where: { courtId: id, dayOfWeek: TUE },
            select: { id: true },
          })
        ).map((x) => x.id);
        await tx.priceRule.deleteMany({ where: { id: { in: ids } } });
        await tx.priceRule.createMany({
          data: RX.map((x: RuleBody) => ({
            courtId: id,
            dayOfWeek: TUE,
            startTime: x.startTime,
            endTime: x.endTime,
            pricePerHour: new Prisma.Decimal(x.pricePerHour),
          })),
        });
      },
      { timeout: 15_000 },
    );
    await held2.promise;
    let bookingDone = false;
    const customer = await customerCookie(); // khách mới: giới hạn 10 đơn sắp tới (booking BR-14)
    const booking = postBooking(customer, id, at(TUE, 16), at(TUE, 18)).then((res) => {
      bookingDone = true;
      return res;
    });
    bookingSent.resolve();
    await sleep(150);
    expect(bookingDone).toBe(false);
    await holder2;
    const res = await booking;
    expect(res.status).toBe(201);
    // 16–17 @400k + 17–18 @600k: giá mới đã commit, không phải snapshot cũ (R2 → 400.000)
    expect(res.body.data.totalPrice).toBe("1000000");
  });
});

describe("copy-courts đọc nháp ngoài transaction (giảm thời gian giữ khoá)", () => {
  it("nguồn đổi sau lần đọc nháp, trước khi có khoá → sao chép bản đã commit sau khoá", async () => {
    const { sport, venue } = await freshVenue();
    const [a, b] = await courtsIn(venue.id, sport.id, 2);
    await insertRules(a!.id, 1, R);

    // Giữ khoá dòng sân nguồn; copy-courts đọc nháp (R) rồi chờ khoá
    const held = deferred();
    const copySent = deferred();
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${a!.id} FOR UPDATE`;
        held.resolve();
        await copySent.promise;
        await sleep(300);
        // Thay nguồn: ngày 1 = R2 (xoá theo khoá chính như service)
        const ids = (
          await tx.priceRule.findMany({ where: { courtId: a!.id }, select: { id: true } })
        ).map((x) => x.id);
        await tx.priceRule.deleteMany({ where: { id: { in: ids } } });
        await tx.priceRule.createMany({
          data: R2.map((x: RuleBody) => ({
            courtId: a!.id,
            dayOfWeek: 1,
            startTime: x.startTime,
            endTime: x.endTime,
            pricePerHour: new Prisma.Decimal(x.pricePerHour),
          })),
        });
      },
      { timeout: 15_000 },
    );
    await held.promise;
    const copy = copyCourts(admin, a!.id, [b!.id]);
    copySent.resolve();
    await holder;

    const res = await copy;
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ courtCount: 1, ruleCount: R2.length });
    expect(await dayRules(b!.id, 1)).toEqual(R2);
  });
});

describe(`Chờ khoá dòng sân quá ${LOCK_WAIT_TIMEOUT_SECONDS} giây → 503 SERVER_BUSY (không 500)`, () => {
  it("lưu giá và đặt sân cùng chờ một sân đang bị giữ khoá → cả hai 503, dữ liệu không đổi", async () => {
    const { sport, venue } = await freshVenue();
    const [court] = await courtsIn(venue.id, sport.id, 1);
    const id = court!.id;
    await insertRules(id, TUE, R);

    const held = deferred();
    const release = deferred();
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${id} FOR UPDATE`;
        held.resolve();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await held.promise;
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      const customer = await customerCookie(); // khách mới: giới hạn 10 đơn sắp tới (booking BR-14)
      const [put, booking] = await Promise.all([
        putDay(admin, id, TUE, R2),
        postBooking(customer, id, at(TUE, 16), at(TUE, 18)),
      ]);
      for (const res of [put, booking]) {
        expect(res.status).toBe(503);
        expect(res.body).toEqual({
          error: { code: "SERVER_BUSY", message: "Hệ thống đang bận, vui lòng thử lại" },
        });
      }
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[server-busy\] lock wait/));
    } finally {
      warn.mockRestore();
      release.resolve();
      await holder;
    }
    expect(await dayRules(id, TUE)).toEqual(R);
    expect(await prisma.booking.count({ where: { courtId: id } })).toBe(0);
  });
});

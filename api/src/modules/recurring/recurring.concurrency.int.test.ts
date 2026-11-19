import type request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { LOCK_WAIT_TIMEOUT_SECONDS, prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
  seedUpcoming,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { fire, hold, waitForLockWaits, waitForNoLockWaits } from "../../../test/lockFixtures";
import { cancelMine } from "../../../test/meFixtures";
import {
  NOW,
  S8_DATES,
  activeSeriesCount,
  cancelSeries,
  countAll,
  createRecurringRow,
  overlappingPairs,
  postRecurring,
  s8,
  seriesBody,
} from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// recurring TC-030, TC-080..TC-088 (design 2.4 chiến lược khoá, 2.9 bảng đồng thời; ADR-0001,
// ADR-0007, ADR-0009, ADR-0010). Ca Promise.all lặp ROUNDS vòng, mỗi vòng sân / khách mới, kiểm DB
// SAU MỖI VÒNG (không có 2 đơn giữ chỗ chồng giờ trên cùng sân; bên thua 0 dòng). Ca tất định giữ
// khoá dòng rồi poll innodb_trx tới khi đủ request LOCK WAIT mới nhả. Không response 500;
// withDeadlockRetry phải thử lại 0 lần. Cần MySQL test.

const ROUNDS = 10;
const DETERMINISTIC_ROUNDS = 3;
const sorted = (rs: request.Response[]) => rs.map((r) => r.status).sort();
const codeOf = (r: request.Response | undefined): string | undefined => r?.body?.error?.code;
const expectNo500 = (rs: request.Response[]) => {
  for (const r of rs) expect(r.status).toBeLessThan(500);
};

let totalRetries = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

beforeEach(() => resetDeadlockRetryCount());
afterEach(() => {
  totalRetries += getDeadlockRetryCount();
  // Thứ tự khoá cố định (courts → venues / sports → users → dòng bookings) → không bao giờ thử lại
  expect(getDeadlockRetryCount()).toBe(0);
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

const lockCourt = (courtId: number) =>
  hold((tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${courtId} FOR UPDATE`);

// Bên thua không có dòng nào ở cả 2 bảng
const expectLoserEmpty = async (userId: number) => {
  expect(await prisma.recurringBooking.count({ where: { userId } })).toBe(0);
  expect(await prisma.booking.count({ where: { userId } })).toBe(0);
};

// KB: Thứ Ba 24/11 18:30–20:00 × 4 – chồng buổi 2..5 của S8 (test-cases ghi 01/12, ngoài cửa sổ
// 14 ngày của ngày bắt đầu → luôn 422; dời sang 24/11 để giữ đúng ý "chồng 4 buổi")
const OVERLAP_DATES = S8_DATES.slice(1, 5);
const kbBody = (courtId: number) => seriesBody(courtId, "2026-11-24", "18:30", 90, 4);

describe("10. Đặt chuỗi đồng thời", () => {
  it(`TC-080: 2 chuỗi chồng nhau cùng sân → [201, 409 BOOKING_CONFLICT], bên thua 0 dòng (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const results = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postRecurring(kb.cookie, kbBody(a.s1.id)),
      ]);
      expectNo500(results);
      expect(sorted(results)).toEqual([201, 409]);
      const loserIdx = results.findIndex((r) => r.status === 409);
      expect(codeOf(results[loserIdx])).toBe("BOOKING_CONFLICT");
      expect(results[loserIdx]!.body.error.details.conflictDates).toEqual(OVERLAP_DATES);
      await expectLoserEmpty(loserIdx === 0 ? ka.user.id : kb.user.id);
      expect(await overlappingPairs([a.s1.id])).toBe(0);
    }
  }, 60_000);

  it(`TC-080 tất định: giữ khoá sân, 2 chuỗi cùng chờ rồi nhả → [201, 409] (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const a = await clusterA();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      await waitForNoLockWaits();
      const lock = await lockCourt(a.s1.id);
      let results: request.Response[];
      let waiting = 0;
      try {
        const pending = Promise.all([
          postRecurring(ka.cookie, s8(a.s1.id)),
          postRecurring(kb.cookie, kbBody(a.s1.id)),
        ]);
        waiting = await waitForLockWaits(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(sorted(results)).toEqual([201, 409]);
      const loserIdx = results.findIndex((r) => r.status === 409);
      expect(codeOf(results[loserIdx])).toBe("BOOKING_CONFLICT");
      await expectLoserEmpty(loserIdx === 0 ? ka.user.id : kb.user.id);
      expect(await overlappingPairs([a.s1.id])).toBe(0);
    }
  }, 60_000);

  // Đơn lẻ trùng ĐÚNG 1 buổi của chuỗi. Dùng buổi 2 (24/11) vì đơn lẻ chỉ đặt được trong 14 ngày
  // (test-cases ghi 15/12 – ngoài cửa sổ của đơn lẻ, đơn đó luôn bị 422 OUT_OF_BOOKING_WINDOW).
  const single = (courtId: number) => bookingBody(courtId, "2026-11-24", "19:00", 60);

  it(`TC-081: chuỗi ‖ đơn lẻ trùng 1 buổi → đúng 1 thành công (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const [r, b] = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postBookingBody(kb.cookie, single(a.s1.id)),
      ]);
      expectNo500([r!, b!]);
      expect(sorted([r!, b!])).toEqual([201, 409]);
      expect(codeOf(r!.status === 409 ? r : b)).toBe("BOOKING_CONFLICT");
      if (r!.status === 409) {
        expect(r!.body.error.details.conflictDates).toEqual(["2026-11-24"]);
        await expectLoserEmpty(ka.user.id);
      } else {
        await expectLoserEmpty(kb.user.id);
      }
      expect(await overlappingPairs([a.s1.id])).toBe(0);
    }
  }, 60_000);

  it.each(["chuỗi trước", "đơn lẻ trước"])(
    `TC-081 tất định (%s): bên tới khoá sân trước thắng (${DETERMINISTIC_ROUNDS} vòng)`,
    async (order) => {
      for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
        const a = await clusterA();
        const [ka, kb] = [await createCustomer(), await createCustomer()];
        const sendR = () => fire(postRecurring(ka.cookie, s8(a.s1.id)));
        const sendB = () => fire(postBookingBody(kb.cookie, single(a.s1.id)));
        await waitForNoLockWaits();
        const lock = await lockCourt(a.s1.id);
        let r: request.Response;
        let b: request.Response;
        try {
          const first = order === "chuỗi trước" ? sendR() : sendB();
          expect(await waitForLockWaits(1)).toBe(1);
          const second = order === "chuỗi trước" ? sendB() : sendR();
          expect(await waitForLockWaits(2)).toBe(2);
          await lock.release();
          [r, b] =
            order === "chuỗi trước"
              ? await Promise.all([first, second])
              : await Promise.all([second, first]);
        } finally {
          await lock.release();
        }
        expectNo500([r, b]);
        expect(sorted([r, b])).toEqual([201, 409]);
        if (order === "chuỗi trước") {
          expect(r.status).toBe(201);
          expect(codeOf(b)).toBe("BOOKING_CONFLICT");
        } else {
          expect(b.status).toBe(201);
          expect(r.body.error).toMatchObject({
            code: "BOOKING_CONFLICT",
            details: { conflictDates: ["2026-11-24"] },
          });
          await expectLoserEmpty(ka.user.id);
        }
        expect(await overlappingPairs([a.s1.id])).toBe(0);
      }
    },
    60_000,
  );

  it(`TC-082: bấm 2 lần cùng chuỗi → [201, 409 ALREADY_BOOKED], đúng 1 chuỗi (${ROUNDS} vòng + tất định)`, async () => {
    const check = async (results: request.Response[], userId: number) => {
      expectNo500(results);
      expect(sorted(results)).toEqual([201, 409]);
      const ok = results.find((r) => r.status === 201)!;
      const dup = results.find((r) => r.status === 409)!;
      expect(codeOf(dup)).toBe("ALREADY_BOOKED");
      expect(dup.body.error.details.recurring.id).toBe(ok.body.data.id);
      expect(await prisma.recurringBooking.count({ where: { userId } })).toBe(1);
      expect(await prisma.booking.count({ where: { userId } })).toBe(8);
    };
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const ka = await createCustomer();
      const results = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postRecurring(ka.cookie, s8(a.s1.id)),
      ]);
      await check(results, ka.user.id);
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const a = await clusterA();
      const ka = await createCustomer();
      await waitForNoLockWaits();
      const lock = await lockCourt(a.s1.id);
      let results: request.Response[];
      try {
        const pending = Promise.all([
          postRecurring(ka.cookie, s8(a.s1.id)),
          postRecurring(ka.cookie, s8(a.s1.id)),
        ]);
        expect(await waitForLockWaits(2)).toBe(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      await check(results, ka.user.id);
    }
  }, 60_000);

  // Khách đã có 2 chuỗi đang hoạt động (Prisma)
  const twoSeries = async (userId: number) => {
    for (let k = 0; k < 2; k++) {
      const c = await clusterA();
      await createRecurringRow({
        userId,
        courtId: c.s1.id,
        date: "2026-11-20",
        start: "08:00",
        weeks: 2,
      });
    }
  };

  it(`TC-083: có 2 chuỗi, song song 2 chuỗi ở 2 sân (2 cụm) → [201, 422 RECURRING_LIMIT_REACHED], đúng 3 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const [a, b] = [await clusterA(), await clusterA()];
      const ka = await createCustomer();
      await twoSeries(ka.user.id);
      const results = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postRecurring(ka.cookie, s8(b.s1.id)),
      ]);
      expectNo500(results);
      expect(sorted(results)).toEqual([201, 422]);
      expect(codeOf(results.find((r) => r.status === 422))).toBe("RECURRING_LIMIT_REACHED");
      expect(await activeSeriesCount(ka.user.id, NOW)).toBe(3);
    }
  }, 60_000);

  it(`TC-083 tất định: giữ khoá users sau khi cả 2 đã khoá sân của mình → [201, 422] (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const [a, b] = [await clusterA(), await clusterA()];
      const ka = await createCustomer();
      await twoSeries(ka.user.id);
      await waitForNoLockWaits();
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${ka.user.id} FOR UPDATE`,
      );
      let results: request.Response[];
      let waiting = 0;
      try {
        const pending = Promise.all([
          postRecurring(ka.cookie, s8(a.s1.id)),
          postRecurring(ka.cookie, s8(b.s1.id)),
        ]);
        waiting = await waitForLockWaits(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(sorted(results)).toEqual([201, 422]);
      expect(await activeSeriesCount(ka.user.id, NOW)).toBe(3);
    }
  }, 60_000);

  it(
    "TC-030: giữ khoá sân > 5 giây → 503 SERVER_BUSY, không tạo gì; nhả rồi gửi lại → 201",
    async () => {
      const a = await clusterA();
      const ka = await createCustomer();
      const before = await countAll();
      await waitForNoLockWaits();
      const lock = await lockCourt(a.s1.id);
      let res: request.Response;
      try {
        res = await postRecurring(ka.cookie, s8(a.s1.id));
      } finally {
        await lock.release();
      }
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("SERVER_BUSY");
      expect(await countAll()).toEqual(before);
      expect((await postRecurring(ka.cookie, s8(a.s1.id))).status).toBe(201);
    },
    (LOCK_WAIT_TIMEOUT_SECONDS + 10) * 1000,
  );
});

// C-1 phương án B (ADR-0010): hai giới hạn mới đếm SAU khoá users → chính xác khi cùng khách gửi
// song song ở nhiều sân (mỗi request khoá sân của mình, rồi xếp hàng ở dòng users).
describe("10. Giới hạn chống giữ sân đồng thời (C-1)", () => {
  const usersLock = (userId: number) =>
    hold((tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);

  // Giữ khoá users, chờ cả 2 request (đã khoá xong sân của mình) cùng LOCK WAIT, rồi nhả
  const raceOnUser = async (userId: number, send: () => Promise<request.Response[]>) => {
    await waitForNoLockWaits();
    const lock = await usersLock(userId);
    let results: request.Response[];
    let waiting = 0;
    try {
      const pending = send();
      waiting = await waitForLockWaits(2);
      await lock.release();
      results = await pending;
    } finally {
      await lock.release();
    }
    expect(waiting).toBe(2);
    return results;
  };

  const activeInVenue = (userId: number, venueId: number) =>
    prisma.recurringBooking.count({
      where: {
        userId,
        court: { venueId },
        bookings: {
          some: {
            status: {
              in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
            },
            endAt: { gt: NOW },
          },
        },
      },
    });

  const expectVenueRace = async (results: request.Response[], userId: number, venueId: number) => {
    expectNo500(results);
    expect(sorted(results)).toEqual([201, 422]);
    expect(codeOf(results.find((r) => r.status === 422))).toBe("RECURRING_VENUE_LIMIT_REACHED");
    expect(await activeInVenue(userId, venueId)).toBe(1);
  };

  it(`C1-07: cùng khách, 2 chuỗi song song ở 2 sân CÙNG cụm → [201, 422 RECURRING_VENUE_LIMIT_REACHED], đúng 1 chuỗi (${ROUNDS} vòng + tất định)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const ka = await createCustomer();
      const results = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postRecurring(ka.cookie, s8(a.s2.id)),
      ]);
      await expectVenueRace(results, ka.user.id, a.venue.id);
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const a = await clusterA();
      const ka = await createCustomer();
      const results = await raceOnUser(ka.user.id, () =>
        Promise.all([postRecurring(ka.cookie, s8(a.s1.id)), postRecurring(ka.cookie, s8(a.s2.id))]),
      );
      await expectVenueRace(results, ka.user.id, a.venue.id);
    }
  }, 60_000);

  // 4 chuỗi (đã huỷ hết buổi) tạo 1 giờ trước, mỗi chuỗi một cụm riêng
  const fourRecent = async (userId: number) => {
    for (let k = 0; k < 4; k++) {
      const c = await clusterA();
      await createRecurringRow({
        userId,
        courtId: c.s1.id,
        date: "2026-11-20",
        start: "08:00",
        weeks: 2,
        statuses: [BookingStatus.CANCELLED, BookingStatus.CANCELLED],
        createdAt: new Date(NOW.getTime() - 60 * 60_000),
      });
    }
  };
  const createdIn24h = (userId: number) =>
    prisma.recurringBooking.count({
      where: { userId, createdAt: { gt: new Date(NOW.getTime() - 24 * 60 * 60_000) } },
    });
  const expectDailyRace = async (results: request.Response[], userId: number) => {
    expectNo500(results);
    expect(sorted(results)).toEqual([201, 422]);
    expect(codeOf(results.find((r) => r.status === 422))).toBe("RECURRING_DAILY_LIMIT_REACHED");
    expect(await createdIn24h(userId)).toBe(5);
  };

  it(`C1-08: đã tạo 4 chuỗi trong 24 giờ, gửi song song chuỗi thứ 5 và 6 ở 2 cụm → [201, 422 RECURRING_DAILY_LIMIT_REACHED], đúng 5 (${ROUNDS} vòng + tất định)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const [a, b] = [await clusterA(), await clusterA()];
      const ka = await createCustomer();
      await fourRecent(ka.user.id);
      const results = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postRecurring(ka.cookie, s8(b.s1.id)),
      ]);
      await expectDailyRace(results, ka.user.id);
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const [a, b] = [await clusterA(), await clusterA()];
      const ka = await createCustomer();
      await fourRecent(ka.user.id);
      const results = await raceOnUser(ka.user.id, () =>
        Promise.all([postRecurring(ka.cookie, s8(a.s1.id)), postRecurring(ka.cookie, s8(b.s1.id))]),
      );
      await expectDailyRace(results, ka.user.id);
    }
  }, 60_000);

  it("TB-2: đổi status (huỷ một đơn) KHÔNG chờ khoá dòng courts – index khoá ngoại court_id không chứa status", async () => {
    const a = await clusterA();
    const ka = await createCustomer();
    const res = await postBookingBody(ka.cookie, bookingBody(a.s1.id, "2026-11-20", "10:00"));
    expect(res.status).toBe(201);
    await waitForNoLockWaits();
    const lock = await lockCourt(a.s1.id);
    try {
      const t0 = performance.now();
      const x = await cancelMine(ka.cookie, res.body.data.id);
      expect(x.status).toBe(200);
      expect(performance.now() - t0).toBeLessThan(1_000);
    } finally {
      await lock.release();
    }
  }, 30_000);
});

describe("10. Huỷ chuỗi đồng thời", () => {
  const seriesOf8 = async () => {
    const a = await clusterA();
    const ka = await createCustomer();
    const res = await postRecurring(ka.cookie, s8(a.s1.id));
    expect(res.status).toBe(201);
    return {
      a,
      ka,
      id: res.body.data.id as number,
      ids: (res.body.data.sessions as { id: number }[]).map((s) => s.id),
    };
  };
  const cancelledRows = (recurringId: number) =>
    prisma.booking.count({ where: { recurringId, status: BookingStatus.CANCELLED } });

  const checkSeriesVsSingle = async (x: request.Response, c: request.Response, id: number) => {
    expectNo500([x, c]);
    expect(x.status).toBe(200);
    if (c.status === 200) {
      expect(x.body.meta.cancelledCount).toBe(7);
    } else {
      expect(c.status).toBe(409);
      expect(codeOf(c)).toBe("BOOKING_ALREADY_CANCELLED");
      expect(x.body.meta.cancelledCount).toBe(8);
    }
    expect(await cancelledRows(id)).toBe(8);
  };

  it(`TC-084: huỷ chuỗi ‖ huỷ một buổi của chuỗi → mỗi buổi huỷ đúng 1 lần (${ROUNDS} vòng + tất định)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { ka, id, ids } = await seriesOf8();
      const [x, c] = await Promise.all([
        cancelSeries(ka.cookie, id),
        cancelMine(ka.cookie, ids[3]!),
      ]);
      await checkSeriesVsSingle(x!, c!, id);
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { ka, id, ids } = await seriesOf8();
      await waitForNoLockWaits();
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM bookings WHERE id = ${ids[3]!} FOR UPDATE`,
      );
      let x: request.Response;
      let c: request.Response;
      try {
        const pending = Promise.all([cancelSeries(ka.cookie, id), cancelMine(ka.cookie, ids[3]!)]);
        expect(await waitForLockWaits(2)).toBe(2);
        await lock.release();
        [x, c] = await pending;
      } finally {
        await lock.release();
      }
      await checkSeriesVsSingle(x, c, id);
    }
  }, 60_000);

  it(`TC-085: 2 lần huỷ cả chuỗi → [200, 422 NOTHING_TO_CANCEL], cancelledCount 8 (${ROUNDS} vòng + tất định)`, async () => {
    const check = async (results: request.Response[], id: number) => {
      expectNo500(results);
      expect(sorted(results)).toEqual([200, 422]);
      expect(results.find((r) => r.status === 200)!.body.meta.cancelledCount).toBe(8);
      expect(codeOf(results.find((r) => r.status === 422))).toBe("NOTHING_TO_CANCEL");
      expect(await cancelledRows(id)).toBe(8);
    };
    for (let i = 0; i < ROUNDS; i++) {
      const { ka, id } = await seriesOf8();
      await check(
        await Promise.all([cancelSeries(ka.cookie, id), cancelSeries(ka.cookie, id)]),
        id,
      );
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { ka, id, ids } = await seriesOf8();
      await waitForNoLockWaits();
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM bookings WHERE id = ${ids[0]!} FOR UPDATE`,
      );
      let results: request.Response[];
      try {
        const pending = Promise.all([cancelSeries(ka.cookie, id), cancelSeries(ka.cookie, id)]);
        expect(await waitForLockWaits(2)).toBe(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      await check(results, id);
    }
  }, 60_000);

  it(`TC-086: huỷ chuỗi ‖ khách khác đặt chuỗi vào đúng các khung → không bao giờ chồng giờ (${ROUNDS} vòng + tất định)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { a, ka, id } = await seriesOf8();
      const kb = await createCustomer();
      const [x, r] = await Promise.all([
        cancelSeries(ka.cookie, id),
        postRecurring(kb.cookie, s8(a.s1.id)),
      ]);
      expectNo500([x!, r!]);
      expect(x!.status).toBe(200);
      expect([201, 409]).toContain(r!.status);
      if (r!.status === 409) expect(codeOf(r)).toBe("BOOKING_CONFLICT");
      expect(await overlappingPairs([a.s1.id])).toBe(0);
    }
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { a, ka, id } = await seriesOf8();
      const kb = await createCustomer();
      await waitForNoLockWaits();
      const lock = await lockCourt(a.s1.id);
      let r: request.Response;
      try {
        const pendingR = fire(postRecurring(kb.cookie, s8(a.s1.id)));
        expect(await waitForLockWaits(1)).toBe(1);
        // Huỷ không khoá sân → trả ngay khi khoá sân còn giữ
        const t0 = performance.now();
        const x = await cancelSeries(ka.cookie, id);
        expect(x.status).toBe(200);
        expect(performance.now() - t0).toBeLessThan(1_000);
        await lock.release();
        r = await pendingR;
      } finally {
        await lock.release();
      }
      expect(r.status).toBe(201);
      expect(await overlappingPairs([a.s1.id])).toBe(0);
    }
  }, 60_000);

  it(`TC-087: 10 đơn lẻ sắp tới; chuỗi ‖ đơn lẻ thứ 11 → R 201, B 422 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const ka = await createCustomer();
      await seedUpcoming(ka.user.id, 10, "2026-11-16");
      const [r, b] = await Promise.all([
        postRecurring(ka.cookie, s8(a.s1.id)),
        postBookingBody(ka.cookie, bookingBody(a.s2.id, "2026-11-17", "10:00")),
      ]);
      expect(r!.status).toBe(201);
      expect(b!.status).toBe(422);
      expect(codeOf(b)).toBe("BOOKING_LIMIT_REACHED");
      expect(await prisma.booking.count({ where: { userId: ka.user.id, recurringId: null } })).toBe(
        10,
      );
      expect(
        await prisma.booking.count({ where: { userId: ka.user.id, recurringId: { not: null } } }),
      ).toBe(8);
    }
  }, 60_000);

  it("TC-088: cả file không phải thử lại deadlock lần nào", () => {
    expect(totalRetries).toBe(0);
  });
});

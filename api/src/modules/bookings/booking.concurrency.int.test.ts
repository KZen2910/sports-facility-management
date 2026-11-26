import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { LOCK_WAIT_TIMEOUT_SECONDS, prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import {
  FRI,
  NOW,
  TOMORROW,
  bookingBody,
  clusterA,
  countBookings,
  createCustomer,
  postBookingBody,
  rule,
  seedUpcoming,
  singleCourtVenue,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { deferred, putDay, sleep } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { logger } from "../../lib/logger";

// Đặt sân đồng thời (test-cases booking mục 5–6: TC-052, TC-060..TC-072; AC-05.x, ADR-0001,
// ADR-0007). Mỗi ca dùng Promise.all, lặp ROUNDS vòng, mỗi vòng sân / khách mới, kiểm DB SAU MỖI
// VÒNG; không response 500; withDeadlockRetry phải thử lại 0 lần (thứ tự khoá đúng thì không có
// deadlock – TL-11). Cần MySQL test.

const ROUNDS = 10;
// Ca tất định không phụ thuộc may rủi nên ít vòng hơn
const DETERMINISTIC_ROUNDS = 3;
const post = postBookingBody;
const statuses = (results: request.Response[]) => results.map((r) => r.status).sort();
const codeOf = (res: request.Response): string | undefined => res.body?.error?.code;

let admin = "";
let totalRetries = 0;

const expectNo500 = (results: request.Response[]) => {
  for (const r of results) expect(r.status).toBeLessThan(500);
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = (await createCustomer({ role: Role.ADMIN })).cookie;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

beforeEach(() => resetDeadlockRetryCount());
afterEach(() => {
  totalRetries += getDeadlockRetryCount();
  // Thứ tự khoá cố định (courts → venues / sports → users) → không bao giờ phải thử lại
  expect(getDeadlockRetryCount()).toBe(0);
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// --- Giữ khoá và chờ request xếp hàng (test tất định) -----------------------------------------

// Transaction test giữ một khoá dòng cho tới khi được nhả (`release`).
const hold = async (lockSql: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
  const held = deferred();
  const release = deferred();
  const holder = prisma.$transaction(
    async (tx) => {
      await lockSql(tx);
      held.resolve();
      await release.promise;
    },
    { timeout: 20_000 },
  );
  await held.promise;
  // Gọi nhiều lần vô hại (nhả trong thân test và lần nữa trong finally)
  return {
    release: async () => {
      release.resolve();
      await holder;
    },
  };
};

// Số transaction InnoDB đang đứng chờ khoá dòng (trx_state = 'LOCK WAIT'). DB test chỉ có file này
// chạy (fileParallelism: false) nên mọi transaction đang chờ là request của test.
const lockWaitCount = async (): Promise<number> => {
  const rows = await prisma.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM information_schema.innodb_trx WHERE trx_state = 'LOCK WAIT'`;
  return Number(rows[0]?.n ?? 0);
};

// Poll tới khi đúng `expected` transaction đang chờ khoá. Hạn chờ nhỏ hơn hẳn
// LOCK_WAIT_TIMEOUT_SECONDS để request chưa bị MySQL huỷ (1205) lúc test nhả khoá.
// Khoảng giữa hai lần poll. Đo trên Windows: poll 20 ms liên tục làm request supertest không chen
// được vào vòng sự kiện (cả 3 giây không thấy transaction nào chờ); 100 ms ổn định.
const POLL_MS = 100;
const waitForLockWaits = async (expected: number, timeoutMs = 3_000): Promise<number> => {
  const deadline = performance.now() + timeoutMs;
  let n = await lockWaitCount();
  while (n < expected && performance.now() < deadline) {
    await sleep(POLL_MS);
    n = await lockWaitCount();
  }
  return n;
};

describe("Đồng thời: cùng sân (ADR-0001)", () => {
  it(`TC-060: 2 khách cùng sân cùng giờ → [201, 409 BOOKING_CONFLICT], DB 1 đơn (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const kb = await createCustomer();
      const body = bookingBody(court.id, TOMORROW, "18:00");
      const results = await Promise.all([post(ka.cookie, body), post(kb.cookie, body)]);
      expect(statuses(results)).toEqual([201, 409]);
      const lost = results.find((r) => r.status === 409)!;
      expect(lost.body).toEqual({
        error: {
          code: "BOOKING_CONFLICT",
          message: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
        },
      });
      const winner = results[0]!.status === 201 ? ka : kb;
      const rows = await prisma.booking.findMany({ where: { courtId: court.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.userId).toBe(winner.user.id);
    }
  });

  // Tất định (review Nên sửa 2): không trông vào việc Promise.all "may mắn" chạy chồng nhau. Test giữ
  // khoá dòng sân, đợi tới khi CẢ HAI request đang đứng chờ đúng khoá đó (innodb_trx LOCK WAIT), rồi
  // mới nhả: chắc chắn hai transaction cùng có mặt ở câu khoá. Bỏ `FOR UPDATE OF c` → request không
  // chờ, phép đợi không thấy 2 transaction chờ khoá → test đỏ (mutation test, design 5).
  it(`TC-060b: giữ khoá sân, 2 request cùng chờ rồi nhả → [201, 409 BOOKING_CONFLICT] (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const body = bookingBody(court.id, TOMORROW, "18:00");
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${court.id} FOR UPDATE`,
      );
      let results: request.Response[];
      let waiting = 0;
      try {
        // Promise.all gọi .then() của supertest → request được gửi ngay, chưa cần await
        const pending = Promise.all([post(ka.cookie, body), post(kb.cookie, body)]);
        waiting = await waitForLockWaits(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(statuses(results)).toEqual([201, 409]);
      expect(codeOf(results.find((r) => r.status === 409)!)).toBe("BOOKING_CONFLICT");
      expect(await countBookings({ courtId: court.id })).toBe(1);
    }
  }, 30_000);

  it(`TC-061: chồng một phần 18:00–19:30 / 19:00–20:00 → đúng 1 thành công (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const results = await Promise.all([
        post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00", 90)),
        post(kb.cookie, bookingBody(court.id, TOMORROW, "19:00", 60)),
      ]);
      expect(statuses(results)).toEqual([201, 409]);
      expect(codeOf(results.find((r) => r.status === 409)!)).toBe("BOOKING_CONFLICT");
      expect(await countBookings({ courtId: court.id })).toBe(1);
    }
  });

  it(`TC-062: liền kề 18:00–19:00 / 19:00–20:00 → [201, 201] (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const results = await Promise.all([
        post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00")),
        post(kb.cookie, bookingBody(court.id, TOMORROW, "19:00")),
      ]);
      expect(statuses(results)).toEqual([201, 201]);
      expect(await countBookings({ courtId: court.id })).toBe(2);
    }
  });

  it(`TC-063: 2 sân cùng cụm, cùng giờ → [201, 201] (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await clusterA();
      const [ka, kb] = [await createCustomer(), await createCustomer()];
      const results = await Promise.all([
        post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00")),
        post(kb.cookie, bookingBody(a.s2.id, TOMORROW, "18:00")),
      ]);
      expect(statuses(results)).toEqual([201, 201]);
      expect(await countBookings({ courtId: { in: [a.s1.id, a.s2.id] } })).toBe(2);
    }
  });

  it(`TC-064: cùng khách bấm 2 lần → [201, 409 ALREADY_BOOKED] kèm đúng đơn (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const body = bookingBody(court.id, TOMORROW, "18:00");
      const results = await Promise.all([post(ka.cookie, body), post(ka.cookie, body)]);
      expect(statuses(results)).toEqual([201, 409]);
      const created = results.find((r) => r.status === 201)!;
      const again = results.find((r) => r.status === 409)!;
      expect(codeOf(again)).toBe("ALREADY_BOOKED");
      expect(again.body.error.details.booking.id).toBe(created.body.data.id);
      expect(again.body.error.details.booking).toEqual(created.body.data);
      expect(await countBookings({ courtId: court.id })).toBe(1);
    }
  });

  it(`TC-065: cùng khách gửi song song 18:00–19:00 và 18:30–19:30 → 1 × 201 + BOOKING_CONFLICT (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const results = await Promise.all([
        post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00")),
        post(ka.cookie, bookingBody(court.id, TOMORROW, "18:30")),
      ]);
      expect(statuses(results)).toEqual([201, 409]);
      expect(codeOf(results.find((r) => r.status === 409)!)).toBe("BOOKING_CONFLICT");
      expect(await countBookings({ courtId: court.id })).toBe(1);
    }
  });

  it(`TC-069: 5 khách cùng 1 khung → 1 × 201, 4 × 409, không 503 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const cookies = [];
      for (let k = 0; k < 5; k++) cookies.push((await createCustomer()).cookie);
      const body = bookingBody(court.id, TOMORROW, "18:00");
      const results = await Promise.all(cookies.map((c) => post(c, body)));
      // Gợi ý 14: không đo thời gian (máy CI chậm làm test chập chờn); chỉ cần không ai phải chờ
      // khoá quá hạn (503 SERVER_BUSY) và không lỗi 500
      expectNo500(results);
      expect(statuses(results)).toEqual([201, 409, 409, 409, 409]);
      for (const r of results.filter((x) => x.status === 409)) {
        expect(codeOf(r)).toBe("BOOKING_CONFLICT");
      }
      expect(await countBookings({ courtId: court.id })).toBe(1);
    }
  });
});

describe("Đồng thời: giới hạn 10 đơn với khoá khách (ADR-0007)", () => {
  it(`TC-066: khách có 9 đơn, đặt song song 2 sân ở 2 cụm → [201, 422], đúng 10 đơn (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const ka = await createCustomer();
      await seedUpcoming(ka.user.id, 9);
      const x = await singleCourtVenue();
      const y = await singleCourtVenue();
      const results = await Promise.all([
        post(ka.cookie, bookingBody(x.court.id, TOMORROW, "18:00")),
        post(ka.cookie, bookingBody(y.court.id, TOMORROW, "18:00")),
      ]);
      expect(statuses(results)).toEqual([201, 422]);
      expect(codeOf(results.find((r) => r.status === 422)!)).toBe("BOOKING_LIMIT_REACHED");
      expect(await countBookings({ userId: ka.user.id, startAt: { gt: NOW } })).toBe(10);
    }
  });

  // Tất định (review Nên sửa 2): khách có 9 đơn, test giữ khoá dòng users của khách; 2 request ở 2
  // sân khác nhau đã khoá được sân của mình và cùng đứng chờ khoá khách → nhả. Dời câu khoá users
  // xuống sau câu đọc thường đầu tiên → snapshot của request thứ hai tạo TRƯỚC khi request thứ nhất
  // commit, phép đếm vẫn thấy 9 → 11 đơn, [201, 201] → test đỏ (mutation test, design 5).
  it(`TC-066b: giữ khoá khách 9 đơn, 2 request 2 sân cùng chờ rồi nhả → [201, 422], đúng 10 đơn (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const ka = await createCustomer();
      await seedUpcoming(ka.user.id, 9);
      const x = await singleCourtVenue();
      const y = await singleCourtVenue();
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${ka.user.id} FOR UPDATE`,
      );
      let results: request.Response[];
      let waiting = 0;
      try {
        const pending = Promise.all([
          post(ka.cookie, bookingBody(x.court.id, TOMORROW, "18:00")),
          post(ka.cookie, bookingBody(y.court.id, TOMORROW, "18:00")),
        ]);
        waiting = await waitForLockWaits(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(statuses(results)).toEqual([201, 422]);
      expect(codeOf(results.find((r) => r.status === 422)!)).toBe("BOOKING_LIMIT_REACHED");
      expect(await countBookings({ userId: ka.user.id, startAt: { gt: NOW } })).toBe(10);
    }
  }, 30_000);

  it(`TC-067: 8 đơn + 2 song song → cả hai 201; 2 khách 9 đơn mỗi người không chặn nhau (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const ka = await createCustomer();
      await seedUpcoming(ka.user.id, 8);
      const x = await singleCourtVenue();
      const y = await singleCourtVenue();
      const r1 = await Promise.all([
        post(ka.cookie, bookingBody(x.court.id, TOMORROW, "18:00")),
        post(ka.cookie, bookingBody(y.court.id, TOMORROW, "18:00")),
      ]);
      expect(statuses(r1)).toEqual([201, 201]);
      expect(await countBookings({ userId: ka.user.id, startAt: { gt: NOW } })).toBe(10);

      const kc = await createCustomer();
      const kd = await createCustomer();
      await seedUpcoming(kc.user.id, 9);
      await seedUpcoming(kd.user.id, 9);
      const r2 = await Promise.all([
        post(kc.cookie, bookingBody(x.court.id, TOMORROW, "20:00")),
        post(kd.cookie, bookingBody(y.court.id, TOMORROW, "20:00")),
      ]);
      expect(statuses(r2)).toEqual([201, 201]);
    }
  });
});

describe("Tài khoản bị xoá giữa lúc đặt (bảo mật T-4)", () => {
  // requireAuth đã thấy user, rồi tài khoản bị xoá khi request đang chờ khoá sân: câu khoá users
  // không có dòng → 401 SESSION_EXPIRED (xoá cookie), không để INSERT vướng khoá ngoại thành 500.
  it("T-4: user bị xoá khi request đang chờ khoá sân → 401 SESSION_EXPIRED, xoá cookie, không tạo đơn", async () => {
    const { court } = await singleCourtVenue();
    const ka = await createCustomer();
    const lock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${court.id} FOR UPDATE`,
    );
    let res: request.Response;
    try {
      const pending = Promise.all([post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00"))]);
      expect(await waitForLockWaits(1)).toBe(1);
      await prisma.user.delete({ where: { id: ka.user.id } });
      await lock.release();
      [res] = await pending;
    } finally {
      await lock.release();
    }
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: {
        code: "SESSION_EXPIRED",
        message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
      },
    });
    expect(String(res.headers["set-cookie"])).toMatch(/access_token=;/);
    expect(await countBookings({ courtId: court.id })).toBe(0);
  }, 30_000);
});

describe("Đồng thời với thao tác của Quản lý", () => {
  it(`TC-068: đặt kèm expectedPrice song song đổi giá → 201 đúng giá kỳ vọng hoặc PRICE_CHANGED (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const [booking, put] = await Promise.all([
        post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00", 60, { expectedPrice: "300000" })),
        putDay(admin, court.id, FRI, [
          rule("06:00", "17:00", 200_000),
          rule("17:00", "23:00", 350_000),
        ]),
      ]);
      expect(put.status).toBe(200);
      if (booking.status === 201) {
        expect(booking.body.data.totalPrice).toBe("300000");
        const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.body.data.id } });
        expect(row.totalPrice.toString()).toBe("300000");
      } else {
        expect(booking.status).toBe(409);
        expect(codeOf(booking)).toBe("PRICE_CHANGED");
        expect(booking.body.error.details.totalPrice).toBe("350000");
        expect(await countBookings({ courtId: court.id })).toBe(0);
      }
    }
  });

  it(`TC-071: đặt 06:00–07:00 song song đổi giờ mở cửa sang 07:00 → 201 hoặc OUTSIDE_OPENING_HOURS (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { venue, court } = await singleCourtVenue();
      const ka = await createCustomer();
      const [booking, put] = await Promise.all([
        post(ka.cookie, bookingBody(court.id, TOMORROW, "06:00")),
        request(app).put(`/api/admin/venues/${venue.id}`).set("Cookie", admin).send({
          name: venue.name,
          slug: venue.slug,
          address: venue.address,
          openTime: "07:00",
          closeTime: "23:00",
          // Đơn vừa tạo (nếu chạy trước) nằm ngoài giờ mới: Quản lý đã xác nhận (venues BR)
          confirmOutsideHours: true,
        }),
      ]);
      expectNo500([booking, put]);
      expect(put.status).toBe(200);
      if (booking.status === 422) {
        // Đơn chạy sau lệnh đổi giờ (đã commit) → báo giờ mới
        expect(booking.body.error).toEqual({
          code: "OUTSIDE_OPENING_HOURS",
          message: "Khung giờ này nằm ngoài giờ mở cửa của sân (07:00 – 23:00)",
        });
      } else {
        expect(booking.status).toBe(201);
      }
    }
  });
});

describe(`Chờ khoá quá ${LOCK_WAIT_TIMEOUT_SECONDS} giây → 503 SERVER_BUSY (TC-052)`, () => {
  const expectBusy = async (courtId: number, cookie: string) => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      const started = performance.now();
      const res = await post(cookie, bookingBody(courtId, TOMORROW, "18:00"));
      const elapsed = performance.now() - started;
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("SERVER_BUSY");
      expect(elapsed).toBeGreaterThan(LOCK_WAIT_TIMEOUT_SECONDS * 1000 - 500);
      expect(elapsed).toBeLessThan(10_000);
      // Log chỉ có lý do + method + đường dẫn, không token / body
      for (const call of warn.mock.calls) {
        const line = String(call[0]);
        expect(line).not.toMatch(/access_token|eyJ/);
      }
    } finally {
      warn.mockRestore();
    }
    expect(getDeadlockRetryCount()).toBe(0);
    expect(await countBookings({ courtId })).toBe(0);
  };

  it("(a) khoá dòng sân bị giữ → 503 sau khoảng 5 s; sân khác cùng cụm vẫn đặt ngay; nhả khoá → 201", async () => {
    const a = await clusterA();
    const ka = await createCustomer();
    const lock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${a.s1.id} FOR UPDATE`,
    );
    try {
      // (e) sân khác cùng cụm: khoá theo từng sân, không chờ
      const started = performance.now();
      const other = await post(
        (await createCustomer()).cookie,
        bookingBody(a.s2.id, TOMORROW, "18:00"),
      );
      expect(other.status).toBe(201);
      expect(performance.now() - started).toBeLessThan(1_000);
      await expectBusy(a.s1.id, ka.cookie);
    } finally {
      await lock.release();
    }
    expect((await post(ka.cookie, bookingBody(a.s1.id, TOMORROW, "18:00"))).status).toBe(201);
  }, 30_000);

  it("(b) khoá dòng khách bị giữ → 503; (c) khoá venues FOR UPDATE bị giữ → 503", async () => {
    const ka = await createCustomer();
    const x = await singleCourtVenue();
    const userLock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${ka.user.id} FOR UPDATE`,
    );
    try {
      await expectBusy(x.court.id, ka.cookie);
    } finally {
      await userLock.release();
    }
    const y = await singleCourtVenue();
    const venueLock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM venues WHERE id = ${y.venue.id} FOR UPDATE`,
    );
    try {
      await expectBusy(y.court.id, ka.cookie);
    } finally {
      await venueLock.release();
    }
    expect((await post(ka.cookie, bookingBody(x.court.id, TOMORROW, "18:00"))).status).toBe(201);
  }, 30_000);

  it("(d) khoá sân bị giữ 1 s rồi commit → đơn chờ rồi 201", async () => {
    const { court } = await singleCourtVenue();
    const ka = await createCustomer();
    const lock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${court.id} FOR UPDATE`,
    );
    let done = false;
    const pending = post(ka.cookie, bookingBody(court.id, TOMORROW, "18:00")).then((res) => {
      done = true;
      return res;
    });
    await new Promise((r) => setTimeout(r, 1_000));
    expect(done).toBe(false);
    await lock.release();
    expect((await pending).status).toBe(201);
  });
});

describe("Tổng kết", () => {
  it("TC-072: cả file không phải thử lại vì deadlock lần nào", () => {
    expect(totalRetries).toBe(0);
  });
});

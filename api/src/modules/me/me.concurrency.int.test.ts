import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import {
  bookingBody,
  createCustomer,
  postBookingBody,
  seedUpcoming,
  singleCourtVenue,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { fire, hold, waitForLockWaits } from "../../../test/lockFixtures";
import {
  NOW,
  cancelMine,
  clearsCookie,
  mkRow,
  rowOf,
  sessionCookieOf,
  vn,
} from "../../../test/meFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// my-account đồng thời (test-cases mục 9: TC-080..TC-089, design 2.7, ADR-0008, ADR-0009).
// Ca Promise.all lặp ROUNDS vòng, mỗi vòng dữ liệu mới, kiểm DB SAU MỖI VÒNG; ca tất định giữ khoá
// dòng rồi poll innodb_trx tới khi request đứng chờ. Không response 500; withDeadlockRetry 0 lần.

const ROUNDS = 10;
const DETERMINISTIC_ROUNDS = 3;
const OLD = "Matkhau2025";
const sorted = (rs: request.Response[]) => rs.map((r) => r.status).sort();
const codeOf = (r: request.Response): string | undefined => r.body?.error?.code;
const expectNo500 = (rs: request.Response[]) => {
  for (const r of rs) expect(r.status).toBeLessThan(500);
};

let oldHash = "";
let totalRetries = 0;

const mkPwUser = async () => {
  const user = await prisma.user.create({
    data: {
      email: uniqueEmail("pw"),
      name: "Khách đổi mật khẩu",
      role: Role.CUSTOMER,
      passwordHash: oldHash,
    },
  });
  return { user, cookie: await cookieFor(user) };
};

const changePw = (cookie: string, newPassword: string) =>
  request(app)
    .post("/api/me/password")
    .set("Cookie", cookie)
    .send({ currentPassword: OLD, newPassword, confirmPassword: newPassword });

const me = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);

const holdingOverlaps = (courtId: number, startAt: Date, endAt: Date) =>
  prisma.booking.count({
    where: {
      courtId,
      status: { in: HOLDING_STATUSES },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
  });

const upcomingOf = (userId: number) =>
  prisma.booking.count({
    where: { userId, status: { in: HOLDING_STATUSES }, startAt: { gt: NOW } },
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  oldHash = await bcrypt.hash(OLD, 4);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

beforeEach(() => resetDeadlockRetryCount());
afterEach(() => {
  totalRetries += getDeadlockRetryCount();
  // Huỷ chỉ giữ một khoá dòng bookings, đặt sân giữ thứ tự courts → users → không có vòng chờ
  expect(getDeadlockRetryCount()).toBe(0);
});

afterAll(async () => {
  vi.useRealTimers();
  // TC-089
  expect(totalRetries).toBe(0);
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// ---------------------------------------------------------------------------------------------
describe("Huỷ đơn song song (ADR-0009)", () => {
  it(`TC-080: 2 yêu cầu huỷ cùng đơn → [200, 409 BOOKING_ALREADY_CANCELLED] (${ROUNDS} vòng)`, async () => {
    const { court } = await singleCourtVenue();
    for (let i = 0; i < ROUNDS; i++) {
      const ka = await createCustomer();
      const row = await mkRow({
        userId: ka.user.id,
        courtId: court.id,
        startAt: vn("2026-11-15", "18:00"),
      });
      const results = await Promise.all([
        cancelMine(ka.cookie, row.id),
        cancelMine(ka.cookie, row.id),
      ]);
      expectNo500(results);
      expect(sorted(results)).toEqual([200, 409]);
      const lost = results.find((r) => r.status === 409)!;
      expect(codeOf(lost)).toBe("BOOKING_ALREADY_CANCELLED");
      const won = results.find((r) => r.status === 200)!;
      const db = await rowOf(row.id);
      expect(db.status).toBe(BookingStatus.CANCELLED);
      expect(db.cancelledAt?.toISOString()).toBe(won.body.data.cancelledAt);
      expect(db.cancelledBy).toBe(CancelActor.CUSTOMER);
    }
  });

  // Bỏ điều kiện `status IN (...)` khỏi câu UPDATE → cả hai khớp → [200, 200] → test đỏ (mutation 2.9)
  it(`TC-081: giữ khoá dòng đơn, 2 yêu cầu cùng chờ rồi nhả → [200, 409] (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    const { court } = await singleCourtVenue();
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const ka = await createCustomer();
      const row = await mkRow({
        userId: ka.user.id,
        courtId: court.id,
        startAt: vn("2026-11-15", "18:00"),
      });
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM bookings WHERE id = ${row.id} FOR UPDATE`,
      );
      let results: request.Response[];
      let waiting = 0;
      try {
        const pending = Promise.all([cancelMine(ka.cookie, row.id), cancelMine(ka.cookie, row.id)]);
        waiting = await waitForLockWaits(2);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(sorted(results)).toEqual([200, 409]);
      expect(codeOf(results.find((r) => r.status === 409)!)).toBe("BOOKING_ALREADY_CANCELLED");
    }
  }, 30_000);

  it(`TC-082: huỷ ‖ khách khác đặt cùng khung → {[200, 201], [200, 409]}, không bao giờ 2 đơn chồng giờ (${ROUNDS} vòng)`, async () => {
    const outcomes = new Set<string>();
    for (let i = 0; i < ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const kb = await createCustomer();
      const row = await mkRow({
        userId: ka.user.id,
        courtId: court.id,
        startAt: vn("2026-11-15", "18:00"),
      });
      const [cancel, book] = await Promise.all([
        cancelMine(ka.cookie, row.id),
        postBookingBody(kb.cookie, bookingBody(court.id, "2026-11-15", "18:00")),
      ]);
      expectNo500([cancel, book]);
      expect(cancel!.status).toBe(200);
      expect([201, 409]).toContain(book!.status);
      if (book!.status === 409) expect(codeOf(book!)).toBe("BOOKING_CONFLICT");
      outcomes.add(String(book!.status));
      expect(
        await holdingOverlaps(court.id, vn("2026-11-15", "18:00"), vn("2026-11-15", "19:00")),
      ).toBeLessThanOrEqual(1);
    }
    expect(outcomes.size).toBeGreaterThan(0);
  });

  it(`TC-083: giữ khoá sân – đặt sân chờ, huỷ vẫn 200 ngay; nhả → đặt 201 (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { court } = await singleCourtVenue();
      const ka = await createCustomer();
      const kb = await createCustomer();
      const row = await mkRow({
        userId: ka.user.id,
        courtId: court.id,
        startAt: vn("2026-11-15", "18:00"),
      });
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${court.id} FOR UPDATE`,
      );
      let book: request.Response;
      let cancel: request.Response;
      let waiting = 0;
      let cancelMs = 0;
      try {
        const pendingBook = fire(
          postBookingBody(kb.cookie, bookingBody(court.id, "2026-11-15", "18:00")),
        );
        waiting = await waitForLockWaits(1);
        const t0 = performance.now();
        cancel = await cancelMine(ka.cookie, row.id);
        cancelMs = performance.now() - t0;
        await lock.release();
        book = await pendingBook;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(1);
      expect(cancel.status).toBe(200);
      expect(cancelMs).toBeLessThan(1000);
      expect(book.status).toBe(201);
      expect(
        await holdingOverlaps(court.id, vn("2026-11-15", "18:00"), vn("2026-11-15", "19:00")),
      ).toBe(1);
    }
  }, 30_000);

  it(`TC-084: huỷ ‖ chính khách đặt đơn thứ 11 → {[200, 201], [200, 422]}, không bao giờ > 10 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const ka = await createCustomer();
      const seeded = await seedUpcoming(ka.user.id, 10, "2026-11-16");
      const { court } = await singleCourtVenue();
      const one = await prisma.booking.findFirstOrThrow({
        where: { userId: ka.user.id, courtId: seeded.id, status: BookingStatus.CONFIRMED },
      });
      const [cancel, book] = await Promise.all([
        cancelMine(ka.cookie, one.id),
        postBookingBody(ka.cookie, bookingBody(court.id, "2026-11-17", "18:00")),
      ]);
      expectNo500([cancel, book]);
      expect(cancel!.status).toBe(200);
      expect([201, 422]).toContain(book!.status);
      if (book!.status === 422) expect(codeOf(book!)).toBe("BOOKING_LIMIT_REACHED");
      expect(await upcomingOf(ka.user.id)).toBeLessThanOrEqual(10);
    }
  });

  it(`TC-085: giữ khoá users – đặt sân chờ, huỷ vẫn 200 ngay; nhả → đặt 201, đúng 10 đơn (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const ka = await createCustomer();
      const seeded = await seedUpcoming(ka.user.id, 10, "2026-11-16");
      const { court } = await singleCourtVenue();
      const one = await prisma.booking.findFirstOrThrow({
        where: { userId: ka.user.id, courtId: seeded.id, status: BookingStatus.CONFIRMED },
      });
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${ka.user.id} FOR UPDATE`,
      );
      let book: request.Response;
      let cancel: request.Response;
      let waiting = 0;
      let cancelMs = 0;
      try {
        const pendingBook = fire(
          postBookingBody(ka.cookie, bookingBody(court.id, "2026-11-17", "18:00")),
        );
        waiting = await waitForLockWaits(1);
        const t0 = performance.now();
        cancel = await cancelMine(ka.cookie, one.id);
        cancelMs = performance.now() - t0;
        await lock.release();
        book = await pendingBook;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(1);
      expect(cancel.status).toBe(200);
      expect(cancelMs).toBeLessThan(1000);
      expect(book.status).toBe(201);
      expect(await upcomingOf(ka.user.id)).toBe(10);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------------------------
describe("Đổi mật khẩu song song (ADR-0008, Q-QA-02)", () => {
  const checkPasswordRace = async (
    user: { id: number },
    results: request.Response[],
    passwords: string[],
    allowed: number[][],
  ) => {
    expectNo500(results);
    expect(allowed).toContainEqual(sorted(results));
    const winIdx = results.findIndex((r) => r.status === 204);
    const loser = results[1 - winIdx]!;
    if (loser.status === 409) {
      expect(loser.body).toEqual({
        error: {
          code: "PASSWORD_CHANGE_CONFLICT",
          message: "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang",
        },
      });
      expect(loser.get("Set-Cookie")).toBeUndefined();
      expect(clearsCookie(loser)).toBe(false);
    }
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.tokenVersion).toBe(1);
    expect(await bcrypt.compare(passwords[winIdx]!, row.passwordHash)).toBe(true);
    // Cookie của request thắng vẫn dùng được (response 409 không xoá cookie)
    const winCookie = sessionCookieOf(results[winIdx]!)!;
    expect((await me(winCookie)).status).toBe(200);
  };

  it(`TC-086: 2 lần đổi cùng phiên → {[204, 409], [204, 401]}, token_version +1 (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { user, cookie } = await mkPwUser();
      const passwords = ["Matkhau2026", "Matkhau2027"];
      const results = await Promise.all(passwords.map((p) => changePw(cookie, p)));
      await checkPasswordRace(user, results, passwords, [
        [204, 409],
        [204, 401],
      ]);
    }
  });

  it(`TC-087: giữ khoá users sau requireAuth, 2 lần đổi cùng chờ ở câu ghi → đúng [204, 409] (${DETERMINISTIC_ROUNDS} vòng)`, async () => {
    for (let i = 0; i < DETERMINISTIC_ROUNDS; i++) {
      const { user, cookie } = await mkPwUser();
      const passwords = ["Matkhau2026", "Matkhau2027"];
      const lock = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`,
      );
      let results: request.Response[];
      let waiting = 0;
      try {
        const pending = Promise.all(passwords.map((p) => changePw(cookie, p)));
        // requireAuth và câu đọc hash là đọc thường (không chờ); bcrypt chạy xong thì cả hai đứng ở
        // câu UPDATE users … WHERE token_version = 0
        waiting = await waitForLockWaits(2, 4_000);
        await lock.release();
        results = await pending;
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      await checkPasswordRace(user, results, passwords, [[204, 409]]);
    }
  }, 40_000);

  it(`TC-088: huỷ ‖ đổi mật khẩu cùng cookie → {[204, 200], [204, 401]}; tất định: huỷ 200 ngay (${ROUNDS} vòng)`, async () => {
    const { court } = await singleCourtVenue();
    for (let i = 0; i < ROUNDS; i++) {
      const { user, cookie } = await mkPwUser();
      const row = await mkRow({
        userId: user.id,
        courtId: court.id,
        startAt: vn("2026-11-15", "18:00"),
      });
      const before = await rowOf(row.id);
      const [pw, cancel] = await Promise.all([
        changePw(cookie, "Matkhau2026"),
        cancelMine(cookie, row.id),
      ]);
      expectNo500([pw!, cancel!]);
      expect(pw!.status).toBe(204);
      expect([200, 401]).toContain(cancel!.status);
      const after = await rowOf(row.id);
      if (cancel!.status === 401) expect(after).toEqual(before);
      else
        expect(after).toMatchObject({
          status: BookingStatus.CANCELLED,
          cancelledBy: CancelActor.CUSTOMER,
        });
    }

    // Tất định
    const { user, cookie } = await mkPwUser();
    const r1 = await mkRow({
      userId: user.id,
      courtId: court.id,
      startAt: vn("2026-11-16", "18:00"),
    });
    const r2 = await mkRow({
      userId: user.id,
      courtId: court.id,
      startAt: vn("2026-11-16", "20:00"),
    });
    const lock = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`,
    );
    let pw: request.Response;
    let cancel: request.Response;
    let waiting = 0;
    try {
      const pendingPw = fire(changePw(cookie, "Matkhau2026"));
      waiting = await waitForLockWaits(1, 4_000);
      cancel = await cancelMine(cookie, r1.id); // đọc tv bằng đọc thường, không chờ khoá users
      await lock.release();
      pw = await pendingPw;
    } finally {
      await lock.release();
    }
    expect(waiting).toBe(1);
    expect(cancel.status).toBe(200);
    expect(pw.status).toBe(204);
    const stale = await cancelMine(cookie, r2.id);
    expect(stale.status).toBe(401);
    expect(codeOf(stale)).toBe("SESSION_EXPIRED");
    expect((await rowOf(r2.id)).status).toBe(BookingStatus.CONFIRMED);
  }, 60_000);
});

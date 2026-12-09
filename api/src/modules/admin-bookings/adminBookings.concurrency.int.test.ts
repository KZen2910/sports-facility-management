import type request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import type { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { cancelBookingAsAdmin } from "../bookings/booking.cancel.service";
import { checkInBooking } from "../bookings/booking.checkin.service";
import { cancelRecurringAsAdmin } from "../recurring/recurring.cancel.service";
import { bookingScopeWhere } from "../staff/staff.scope";
import {
  type AdminWorld,
  MINUTE,
  N0,
  adminWorld,
  mkB,
  mkD123,
  mkSeries,
  plus,
  postCancel,
  postCancelSeries,
  rowOf,
  vn,
} from "../../../test/adminBookingFixtures";
import { bookingBody, createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  fire,
  hold,
  lockWaitCount,
  waitForLockWaits,
  waitForNoLockWaits,
} from "../../../test/lockFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { cancelSeries, overlappingPairs } from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-bookings đồng thời (design 2.9, test-cases mục 7: TC-065..TC-073). Ca Promise.all lặp
// ROUNDS vòng, mỗi vòng đơn / chuỗi mới, kiểm DB sau mỗi vòng; ca tất định giữ khoá dòng trong
// transaction của test rồi poll innodb_trx tới khi đủ request đứng chờ. Không 5xx (trừ ca 503 cố
// ý), withDeadlockRetry 0 lần.

const ROUNDS = 10;
const FAST_MS = 1_000;
const REASON_A = "Lý do của Quản lý A";
const REASON_B = "Lý do của Quản lý B";
const codeOf = (r: request.Response): string | undefined => r.body?.error?.code;
const sortedStatuses = (rs: request.Response[]) => rs.map((r) => r.status).sort();
const expectNo5xx = (rs: request.Response[]) => {
  for (const r of rs) expect(r.status).toBeLessThan(500);
};

type Outcome = { ok: true; value?: unknown } | { ok: false; code: string };
const settle = async (p: Promise<unknown>): Promise<Outcome> => {
  try {
    return { ok: true, value: await p };
  } catch (err) {
    return { ok: false, code: (err as AppError).code };
  }
};

let w: AdminWorld;
let totalRetries = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
});

beforeEach(() => {
  resetDeadlockRetryCount();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterEach(() => {
  totalRetries += getDeadlockRetryCount();
});

afterAll(async () => {
  try {
    // TC-073: không lần thử lại deadlock nào trong cả file
    expect(totalRetries).toBe(0);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const lockBooking = (id: number) =>
  hold((tx) => tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id} FOR UPDATE`);

// Chạy 2 request theo thứ tự tới khoá định trước: giữ khoá dòng, gửi `first`, chờ nó LOCK WAIT,
// gửi `second`, chờ 2 LOCK WAIT, nhả. Trả kết quả theo thứ tự [first, second].
const deterministic = async <A, B>(
  lockId: number,
  first: () => PromiseLike<A>,
  second: () => PromiseLike<B>,
): Promise<[A, B]> => {
  await waitForNoLockWaits();
  const lock = await lockBooking(lockId);
  try {
    const p1 = fire(first());
    expect(await waitForLockWaits(1)).toBe(1);
    const p2 = fire(second());
    expect(await waitForLockWaits(2)).toBe(2);
    await lock.release();
    return await Promise.all([p1, p2]);
  } finally {
    await lock.release();
  }
};

// Không dòng nào vừa có checked_in_at vừa có cancelled_at
const expectNoMixedRows = async () => {
  const n = await prisma.booking.count({
    where: { checkedInAt: { not: null }, cancelledAt: { not: null } },
  });
  expect(n).toBe(0);
};

const expectAdminRow = async (id: number, adminId: number, reason: string) => {
  expect(await rowOf(id)).toMatchObject({
    status: BookingStatus.CANCELLED,
    cancelledBy: CancelActor.ADMIN,
    cancelledById: adminId,
    cancelReason: reason,
  });
};
const expectCustomerRow = async (id: number) => {
  expect(await rowOf(id)).toMatchObject({
    status: BookingStatus.CANCELLED,
    cancelledBy: CancelActor.CUSTOMER,
    cancelledById: null,
    cancelReason: null,
  });
};

// ---------------------------------------------------------------------------------------------
describe("TC-065: Quản lý huỷ ‖ khách tự huỷ (ca 1)", () => {
  const checkWinner = async (id: number, admin: request.Response, customer: request.Response) => {
    expect(sortedStatuses([admin, customer])).toEqual([200, 409]);
    const loser = admin.status === 200 ? customer : admin;
    expect(codeOf(loser)).toBe("BOOKING_ALREADY_CANCELLED");
    if (admin.status === 200) await expectAdminRow(id, w.QL.user.id, REASON_A);
    else await expectCustomerRow(id);
  };

  it(`Promise.all ${ROUNDS} vòng → [200, 409], DB khớp bên thắng`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const [admin, customer] = await Promise.all([
        postCancel(w.QL.cookie, d.id, { reason: REASON_A }),
        cancelMine(w.KA.cookie, d.id),
      ]);
      expectNo5xx([admin, customer]);
      await checkWinner(d.id, admin, customer);
    }
  });

  it.each([
    ["Quản lý tới khoá trước", "admin-first"],
    ["khách tới khoá trước", "customer-first"],
  ])("tất định: %s → bên đó thắng", async (_label, order) => {
    for (let i = 0; i < 3; i++) {
      const d = await mkD123(w);
      const admin = () => postCancel(w.QL.cookie, d.id, { reason: REASON_A });
      const customer = () => cancelMine(w.KA.cookie, d.id);
      let a: request.Response;
      let c: request.Response;
      if (order === "admin-first") [a, c] = await deterministic(d.id, admin, customer);
      else [c, a] = await deterministic(d.id, customer, admin);
      expect(a.status).toBe(order === "admin-first" ? 200 : 409);
      await checkWinner(d.id, a, c);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-066: Quản lý huỷ ‖ nhân viên check-in (ca 2, service, now = start − 10')", () => {
  const nvScope = () => bookingScopeWhere({ userId: w.NV.user.id, role: Role.STAFF });
  const runCheckIn = (id: number, start: Date) =>
    settle(
      checkInBooking({
        bookingId: id,
        actor: { userId: w.NV.user.id, role: Role.STAFF },
        courtScope: nvScope(),
        now: plus(start, -10 * MINUTE),
      }),
    );
  const runCancel = (id: number, start: Date) =>
    settle(
      cancelBookingAsAdmin({
        bookingId: id,
        adminId: w.QL.user.id,
        reason: REASON_A,
        now: plus(start, -10 * MINUTE),
      }),
    );
  const expectConsistent = async (id: number, checkIn: Outcome, cancel: Outcome) => {
    const row = await rowOf(id);
    if (checkIn.ok) {
      expect(cancel).toEqual({ ok: false, code: "BOOKING_NOT_CANCELLABLE" });
      expect(row.status).toBe("CHECKED_IN");
      expect(row.cancelledAt).toBeNull();
    } else {
      expect(checkIn).toEqual({ ok: false, code: "BOOKING_ALREADY_CANCELLED" });
      expect(cancel.ok).toBe(true);
      expect(row.status).toBe("CANCELLED");
      expect(row.checkedInAt).toBeNull();
    }
  };

  it(`Promise.all ${ROUNDS} vòng: đúng một bên thắng`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const [checkIn, cancel] = await Promise.all([
        runCheckIn(d.id, d.startAt),
        runCancel(d.id, d.startAt),
      ]);
      await expectConsistent(d.id, checkIn, cancel);
    }
    await expectNoMixedRows();
  });

  it.each([
    ["check-in tới khoá trước", "checkin-first"],
    ["huỷ tới khoá trước", "cancel-first"],
  ])("tất định: %s → bên đó thắng", async (_label, order) => {
    for (let i = 0; i < 3; i++) {
      const d = await mkD123(w);
      let checkIn: Outcome;
      let cancel: Outcome;
      if (order === "checkin-first") {
        [checkIn, cancel] = await deterministic(
          d.id,
          () => runCheckIn(d.id, d.startAt),
          () => runCancel(d.id, d.startAt),
        );
      } else {
        [cancel, checkIn] = await deterministic(
          d.id,
          () => runCancel(d.id, d.startAt),
          () => runCheckIn(d.id, d.startAt),
        );
      }
      expect(checkIn.ok).toBe(order === "checkin-first");
      await expectConsistent(d.id, checkIn, cancel);
    }
    await expectNoMixedRows();
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-067: 2 Quản lý huỷ cùng đơn (ca 3)", () => {
  const check = async (id: number, a: request.Response, b: request.Response) => {
    expect(sortedStatuses([a, b])).toEqual([200, 409]);
    if (a.status === 200) await expectAdminRow(id, w.QL.user.id, REASON_A);
    else await expectAdminRow(id, w.QL2.user.id, REASON_B);
  };

  it(`Promise.all ${ROUNDS} vòng: người huỷ và lý do cùng một bên thắng`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const [a, b] = await Promise.all([
        postCancel(w.QL.cookie, d.id, { reason: REASON_A }),
        postCancel(w.QL2.cookie, d.id, { reason: REASON_B }),
      ]);
      expectNo5xx([a, b]);
      await check(d.id, a, b);
    }
  });

  it("tất định: QL tới trước → QL thắng", async () => {
    for (let i = 0; i < 3; i++) {
      const d = await mkD123(w);
      const [a, b] = await deterministic(
        d.id,
        () => postCancel(w.QL.cookie, d.id, { reason: REASON_A }),
        () => postCancel(w.QL2.cookie, d.id, { reason: REASON_B }),
      );
      expect(a.status).toBe(200);
      await check(d.id, a, b);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Chuỗi 6 buổi Thứ Tư 25/11 … 30/12 18:00–19:30 của KB trên B1 (TC-072 dùng B1 06:00–16:00 cùng ngày), mọi buổi huỷ được (kể cả khách ≥ 24 giờ)
const mkSix = () =>
  mkSeries({
    userId: w.KB.user.id,
    courtId: w.B1.id,
    date: "2026-11-25",
    start: "18:00",
    weeks: 6,
  });
const statesOf = (ids: number[]) =>
  prisma.booking.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    select: { id: true, status: true, cancelledBy: true, cancelledById: true, cancelReason: true },
  });

describe("TC-068: huỷ chuỗi ‖ khách huỷ một buổi / cả chuỗi / nhân viên check-in (ca 4)", () => {
  it(`(a) ‖ khách huỷ buổi 3 – ${ROUNDS} vòng: mỗi buổi huỷ đúng 1 lần, tổng = 6`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { series, ids } = await mkSix();
      const [ar, c] = await Promise.all([
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON_A }),
        cancelMine(w.KB.cookie, ids[2]!),
      ]);
      expectNo5xx([ar, c]);
      expect(ar.status).toBe(200);
      expect(ar.body.data.cancelledCount + (c.status === 200 ? 1 : 0)).toBe(6);
      if (c.status !== 200) expect(codeOf(c)).toBe("BOOKING_ALREADY_CANCELLED");
      const rows = await statesOf(ids);
      expect(rows.every((r) => r.status === BookingStatus.CANCELLED)).toBe(true);
      const third = rows.find((r) => r.id === ids[2])!;
      expect(third.cancelledBy).toBe(c.status === 200 ? CancelActor.CUSTOMER : CancelActor.ADMIN);
    }
  });

  it(`(b) ‖ khách huỷ cả chuỗi – ${ROUNDS} vòng: tổng 6, bên về 0 nhận 422, mỗi buổi thuộc một bên`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { series, ids } = await mkSix();
      const [ar, x] = await Promise.all([
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON_A }),
        cancelSeries(w.KB.cookie, series.id),
      ]);
      expectNo5xx([ar, x]);
      const adminCount = ar.status === 200 ? (ar.body.data.cancelledCount as number) : 0;
      const customerCount = x.status === 200 ? (x.body.meta.cancelledCount as number) : 0;
      expect(adminCount + customerCount).toBe(6);
      for (const r of [ar, x]) {
        if (r.status !== 200) {
          expect(r.status).toBe(422);
          expect(codeOf(r)).toBe("NOTHING_TO_CANCEL");
        }
      }
      const rows = await statesOf(ids);
      expect(rows.filter((r) => r.cancelledBy === CancelActor.ADMIN)).toHaveLength(adminCount);
      expect(rows.filter((r) => r.cancelledBy === CancelActor.CUSTOMER)).toHaveLength(
        customerCount,
      );
      for (const r of rows) {
        if (r.cancelledBy === CancelActor.ADMIN) {
          expect(r).toMatchObject({ cancelledById: w.QL.user.id, cancelReason: REASON_A });
        } else expect(r).toMatchObject({ cancelledById: null, cancelReason: null });
      }
    }
  });

  it(`(c) ‖ nhân viên check-in buổi đầu (service, now = start − 10') – ${ROUNDS} vòng`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      // Buổi đầu trên A1 (NV được gán A), các buổi sau theo tuần
      const { series, ids } = await mkSeries({
        userId: w.KB.user.id,
        courtId: w.A2.id,
        date: "2026-11-25",
        start: `${String(6 + i).padStart(2, "0")}:00`,
        weeks: 6,
      });
      const start = (await prisma.booking.findUniqueOrThrow({ where: { id: ids[0]! } })).startAt;
      const now = plus(start, -10 * MINUTE);
      const [ar, k] = await Promise.all([
        settle(
          cancelRecurringAsAdmin({
            recurringId: series.id,
            adminId: w.QL.user.id,
            reason: REASON_A,
            now,
          }),
        ),
        settle(
          checkInBooking({
            bookingId: ids[0]!,
            actor: { userId: w.NV.user.id, role: Role.STAFF },
            courtScope: bookingScopeWhere({ userId: w.NV.user.id, role: Role.STAFF }),
            now,
          }),
        ),
      ]);
      expect(ar.ok).toBe(true);
      const count = ar.ok ? (ar.value as { cancelledCount: number }).cancelledCount : -1;
      const head = await rowOf(ids[0]!);
      if (k.ok) {
        expect(head.status).toBe(BookingStatus.CHECKED_IN);
        expect(count).toBe(5);
      } else {
        expect(k).toEqual({ ok: false, code: "BOOKING_ALREADY_CANCELLED" });
        expect(head.status).toBe(BookingStatus.CANCELLED);
        expect(count).toBe(6);
      }
    }
    await expectNoMixedRows();
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-069: 2 Quản lý huỷ cùng chuỗi; huỷ chuỗi ‖ Quản lý khác huỷ lẻ", () => {
  it(`(a) ${ROUNDS} vòng: tổng 6, bên về 0 nhận 422`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { series } = await mkSix();
      const rs = await Promise.all([
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON_A }),
        postCancelSeries(w.QL2.cookie, series.id, { reason: REASON_B }),
      ]);
      expectNo5xx(rs);
      const total = rs.reduce(
        (s, r) => s + (r.status === 200 ? (r.body.data.cancelledCount as number) : 0),
        0,
      );
      expect(total).toBe(6);
      for (const r of rs) if (r.status !== 200) expect(codeOf(r)).toBe("NOTHING_TO_CANCEL");
    }
  });

  it(`(b) ${ROUNDS} vòng: buổi 2 huỷ đúng 1 lần, tổng đúng`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { series, ids } = await mkSix();
      const [ar, ac] = await Promise.all([
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON_A }),
        postCancel(w.QL2.cookie, ids[1]!, { reason: REASON_B }),
      ]);
      expectNo5xx([ar, ac]);
      expect(ar.status).toBe(200);
      expect(ar.body.data.cancelledCount + (ac.status === 200 ? 1 : 0)).toBe(6);
      if (ac.status === 200) await expectAdminRow(ids[1]!, w.QL2.user.id, REASON_B);
      else {
        expect(codeOf(ac)).toBe("BOOKING_ALREADY_CANCELLED");
        await expectAdminRow(ids[1]!, w.QL.user.id, REASON_A);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-070: tất định – huỷ hộ không xin khoá sân / người dùng", () => {
  it(`giữ courts A1 + users QL, KA, KB FOR UPDATE → AC và AR 200 < 1 s, không LOCK WAIT (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await waitForNoLockWaits();
      const d = await mkD123(w);
      const s = await mkSeries({
        userId: w.KB.user.id,
        courtId: w.A1.id,
        date: "2026-11-25",
        start: `${String(6 + i).padStart(2, "0")}:00`,
        weeks: 3,
      });
      const lock = await hold(async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM users WHERE id IN (${w.QL.user.id}, ${w.KA.user.id}, ${w.KB.user.id}) FOR UPDATE`;
      });
      let ac: request.Response;
      let ar: request.Response;
      let msAc = 0;
      let msAr = 0;
      let waits = -1;
      try {
        let t0 = performance.now();
        ac = await postCancel(w.QL.cookie, d.id, { reason: REASON_A });
        msAc = performance.now() - t0;
        t0 = performance.now();
        ar = await postCancelSeries(w.QL.cookie, s.series.id, { reason: REASON_A });
        msAr = performance.now() - t0;
        waits = await lockWaitCount();
      } finally {
        await lock.release();
      }
      expect(ac.status).toBe(200);
      expect(ar.status).toBe(200);
      expect(msAc).toBeLessThan(FAST_MS);
      expect(msAr).toBeLessThan(FAST_MS);
      expect(waits).toBe(0);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-071: chờ khoá dòng > 5 s → 503 SERVER_BUSY", () => {
  it("503, đơn vẫn CONFIRMED; gửi lại → 200", async () => {
    await waitForNoLockWaits();
    const d = await mkD123(w);
    const lock = await lockBooking(d.id);
    let res: request.Response;
    try {
      res = await postCancel(w.QL.cookie, d.id, { reason: REASON_A });
    } finally {
      await lock.release();
    }
    expect(res.status).toBe(503);
    expect(codeOf(res)).toBe("SERVER_BUSY");
    expect((await rowOf(d.id)).status).toBe(BookingStatus.CONFIRMED);
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON_A })).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-072: huỷ hộ ‖ đặt sân vào đúng khung đó (ca 6)", () => {
  it(`${ROUNDS} vòng: huỷ 200 + đặt ∈ {201, 409}; không bao giờ 2 đơn giữ chỗ chồng giờ`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const hour = `${String(6 + i).padStart(2, "0")}:00`;
      const d = await mkB({
        userId: w.KA.user.id,
        courtId: w.B1.id,
        startAt: vn("2026-11-25", hour),
        minutes: 60,
      });
      const kb = await createCustomer();
      const [ac, b] = await Promise.all([
        postCancel(w.QL.cookie, d.id, { reason: REASON_A }),
        postBookingBody(kb.cookie, bookingBody(w.B1.id, "2026-11-25", hour, 60)),
      ]);
      expectNo5xx([ac, b]);
      expect(ac.status).toBe(200);
      expect([201, 409]).toContain(b.status);
      if (b.status === 409) expect(codeOf(b)).toBe("BOOKING_CONFLICT");
      expect(await overlappingPairs([w.B1.id])).toBe(0);
    }
  });
});

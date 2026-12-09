import { deleteBookings } from "../../../test/bookingCleanup";
import type request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { cancelBooking } from "../bookings/booking.cancel.service";
import { checkInBooking } from "../bookings/booking.checkin.service";
import { bookingScopeWhere } from "./staff.scope";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  fire,
  hold,
  lockWaitCount,
  waitForLockWaits,
  waitForNoLockWaits,
} from "../../../test/lockFixtures";
import {
  HOUR,
  MINUTE,
  N0,
  TODAY,
  type StaffWorld,
  assign,
  getSchedule,
  getStaffVenues,
  mkD101,
  plus,
  postCheckIn,
  staffRowOf,
  staffWorld,
  unassign,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// staff-schedule đồng thời (design 2.6, test-cases mục 6: TC-041, TC-053, TC-060..TC-065).
// Ca Promise.all lặp ROUNDS vòng, mỗi vòng đơn mới, kiểm DB sau mỗi vòng; ca tất định giữ khoá dòng
// trong transaction của test rồi poll innodb_trx tới khi đủ request đứng chờ. Không 5xx (trừ ca 503
// cố ý), withDeadlockRetry 0 lần.

const ROUNDS = 10;
const FAST_MS = 1_000;
const codeOf = (r: request.Response): string | undefined => r.body?.error?.code;
const sortedStatuses = (rs: request.Response[]) => rs.map((r) => r.status).sort();
const expectNo5xx = (rs: request.Response[]) => {
  for (const r of rs) expect(r.status).toBeLessThan(500);
};

let w: StaffWorld;
let totalRetries = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await staffWorld();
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
    // TC-065: không lần thử lại deadlock nào trong cả file
    expect(totalRetries).toBe(0);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const lockBooking = (id: number) =>
  hold((tx) => tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id} FOR UPDATE`);

// Không dòng nào vừa có checked_in_at vừa có cancelled_at
const expectNoMixedRows = async () => {
  const n = await prisma.booking.count({
    where: { checkedInAt: { not: null }, cancelledAt: { not: null } },
  });
  expect(n).toBe(0);
};

describe("TC-060: 2 nhân viên check-in cùng đơn (AC-05.4, ca 1)", () => {
  it(`Promise.all ${ROUNDS} vòng → [200, 409]; người thắng được ghi đúng 1 lần`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD101(w);
      const rs = await Promise.all([
        postCheckIn(w.NV.cookie, d.id),
        postCheckIn(w.NV2.cookie, d.id),
      ]);
      expectNo5xx(rs);
      expect(sortedStatuses(rs)).toEqual([200, 409]);
      const winner = rs.findIndex((r) => r.status === 200);
      const loser = rs[1 - winner]!;
      expect(codeOf(loser)).toBe("BOOKING_ALREADY_CHECKED_IN");
      const row = await staffRowOf(d.id);
      expect(row.checkedInById).toBe(winner === 0 ? w.NV.user.id : w.NV2.user.id);
      expect(row.checkedInAt?.toISOString()).toBe(rs[winner]!.body.data.checkedInAt);
    }
  });

  it("tất định: giữ khoá dòng, 2 request LOCK WAIT, nhả → [200, 409]", async () => {
    for (let i = 0; i < 3; i++) {
      await waitForNoLockWaits();
      const d = await mkD101(w);
      const lock = await lockBooking(d.id);
      let rs: request.Response[] = [];
      let waiting = 0;
      try {
        const p1 = fire(postCheckIn(w.NV.cookie, d.id));
        const p2 = fire(postCheckIn(w.NV2.cookie, d.id));
        waiting = await waitForLockWaits(2);
        await lock.release();
        rs = await Promise.all([p1, p2]);
      } finally {
        await lock.release();
      }
      expect(waiting).toBe(2);
      expect(sortedStatuses(rs)).toEqual([200, 409]);
      // rs giữ thứ tự [NV, NV2]; response chỉ có tên người check-in (T3), không có id
      const winner = rs.findIndex((r) => r.status === 200);
      const row = await staffRowOf(d.id);
      expect(row.checkedInById).toBe(winner === 0 ? w.NV.user.id : w.NV2.user.id);
      expect(rs[winner]!.body.data.checkedInBy).toEqual({
        name: winner === 0 ? "Nhân viên QA" : "Nhân viên QA 2",
      });
      expect(row.checkedInAt?.toISOString()).toBe(rs[winner]!.body.data.checkedInAt);
    }
  });
});

describe("TC-061: check-in ‖ khách huỷ (ca 2, gọi service, now riêng mỗi bên)", () => {
  type Outcome = { ok: true } | { ok: false; code: string };
  const settle = async (p: Promise<unknown>): Promise<Outcome> => {
    try {
      await p;
      return { ok: true };
    } catch (err) {
      return { ok: false, code: (err as AppError).code };
    }
  };
  const runCheckIn = (id: number, start: Date) =>
    settle(
      checkInBooking({
        bookingId: id,
        actor: { userId: w.NV.user.id, role: w.NV.user.role },
        courtScope: bookingScopeWhere({ userId: w.NV.user.id, role: w.NV.user.role }),
        now: plus(start, -10 * MINUTE),
      }),
    );
  const runCancel = (id: number, start: Date) =>
    settle(
      cancelBooking({
        bookingId: id,
        actor: { userId: w.KA.user.id, kind: "CUSTOMER" },
        now: plus(start, -25 * HOUR),
      }),
    );

  const expectConsistent = async (id: number, checkIn: Outcome, cancel: Outcome) => {
    const row = await staffRowOf(id);
    if (checkIn.ok) {
      expect(cancel).toEqual({ ok: false, code: "BOOKING_NOT_CANCELLABLE" });
      expect(row.status).toBe("CHECKED_IN");
      expect(row.cancelledAt).toBeNull();
    } else {
      expect(checkIn).toEqual({ ok: false, code: "BOOKING_ALREADY_CANCELLED" });
      expect(cancel).toEqual({ ok: true });
      expect(row.status).toBe("CANCELLED");
      expect(row.checkedInAt).toBeNull();
    }
  };

  it(`Promise.all ${ROUNDS} vòng: đúng một bên thắng, trạng thái khớp`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD101(w);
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
      await waitForNoLockWaits();
      const d = await mkD101(w);
      const lock = await lockBooking(d.id);
      let checkIn: Outcome | undefined;
      let cancel: Outcome | undefined;
      try {
        let pCheckIn: Promise<Outcome>;
        let pCancel: Promise<Outcome>;
        if (order === "checkin-first") {
          pCheckIn = runCheckIn(d.id, d.startAt);
          expect(await waitForLockWaits(1)).toBe(1);
          pCancel = runCancel(d.id, d.startAt);
        } else {
          pCancel = runCancel(d.id, d.startAt);
          expect(await waitForLockWaits(1)).toBe(1);
          pCheckIn = runCheckIn(d.id, d.startAt);
        }
        expect(await waitForLockWaits(2)).toBe(2);
        await lock.release();
        [checkIn, cancel] = await Promise.all([pCheckIn, pCancel]);
      } finally {
        await lock.release();
      }
      expect(checkIn.ok).toBe(order === "checkin-first");
      await expectConsistent(d.id, checkIn, cancel);
    }
    await expectNoMixedRows();
  });
});

describe("TC-062: sân / users đang bị khoá → check-in chạy ngay (ca 3)", () => {
  const timedCheckIn = async (cookie: string, id: number) => {
    const t0 = performance.now();
    const res = await postCheckIn(cookie, id);
    return { res, ms: performance.now() - t0 };
  };

  it.each([
    ["(a) dòng courts của sân (như đặt sân / bảng giá)", "court"],
    ["(b) dòng users của nhân viên", "staff"],
    ["(c) dòng users của khách chủ đơn", "owner"],
  ])(`%s – ${ROUNDS} vòng, 200 < 1 s, không LOCK WAIT`, async (_label, what) => {
    for (let i = 0; i < ROUNDS; i++) {
      await waitForNoLockWaits();
      const d = await mkD101(w);
      const lock = await hold((tx) => {
        if (what === "court")
          return tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`;
        const uid = what === "staff" ? w.NV.user.id : w.KA.user.id;
        return tx.$queryRaw`SELECT id FROM users WHERE id = ${uid} FOR UPDATE`;
      });
      let r: Awaited<ReturnType<typeof timedCheckIn>>;
      let waits = -1;
      try {
        r = await timedCheckIn(w.NV.cookie, d.id);
        waits = await lockWaitCount();
      } finally {
        await lock.release();
      }
      expect(r.res.status).toBe(200);
      expect(r.ms).toBeLessThan(FAST_MS);
      expect(waits).toBe(0);
    }
  });
});

describe("TC-063: check-in ‖ Quản lý gỡ cụm (ca 4, ADR-0011)", () => {
  it(`Promise.all ${ROUNDS} vòng: {200 + CHECKED_IN, 404 + CONFIRMED}; DELETE không bị chặn`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD101(w);
      const [res, del] = await Promise.all([
        postCheckIn(w.NV2.cookie, d.id),
        prisma.staffVenue.deleteMany({ where: { userId: w.NV2.user.id, venueId: w.A.id } }),
      ]);
      expect(del.count).toBe(1);
      expectNo5xx([res]);
      const row = await staffRowOf(d.id);
      if (res.status === 200) expect(row.status).toBe("CHECKED_IN");
      else {
        expect(res.status).toBe(404);
        expect(codeOf(res)).toBe("NOT_FOUND");
        expect(row.status).toBe("CONFIRMED");
      }
      await assign(w.NV2.user.id, w.A.id);
    }
  });

  it(`tất định: giữ khoá X dòng staff_venues → check-in 200 < 1 s (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await waitForNoLockWaits();
      const d = await mkD101(w);
      const lock = await hold(
        (tx) =>
          tx.$queryRaw`SELECT user_id FROM staff_venues WHERE user_id = ${w.NV2.user.id} AND venue_id = ${w.A.id} FOR UPDATE`,
      );
      let res: request.Response;
      let ms = 0;
      try {
        const t0 = performance.now();
        res = await postCheckIn(w.NV2.cookie, d.id);
        ms = performance.now() - t0;
      } finally {
        await lock.release();
      }
      expect(res.status).toBe(200);
      expect(ms).toBeLessThan(FAST_MS);
    }
  });

  it("gỡ thật rồi check-in → 404 (sau khi gán lại → 200)", async () => {
    const d = await mkD101(w);
    await unassign(w.NV2.user.id, w.A.id);
    try {
      expect((await postCheckIn(w.NV2.cookie, d.id)).status).toBe(404);
    } finally {
      await assign(w.NV2.user.id, w.A.id);
    }
    expect((await postCheckIn(w.NV2.cookie, d.id)).status).toBe(200);
  });
});

describe("TC-064: check-in ‖ đặt sân khác trên cùng sân (ca 5)", () => {
  it(`Promise.all ${ROUNDS} vòng → 200 và 201`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD101(w);
      const kb = await createCustomer();
      const [checkIn, booking] = await Promise.all([
        postCheckIn(w.NV.cookie, d.id),
        postBookingBody(kb.cookie, {
          courtId: w.A1.id,
          startAt: vn(TODAY, "20:00").toISOString(),
          endAt: vn(TODAY, "21:00").toISOString(),
        }),
      ]);
      expectNo5xx([checkIn, booking]);
      expect(checkIn.status).toBe(200);
      expect(booking.status).toBe(201);
      await deleteBookings({ where: { id: booking.body.data.id } });
    }
  });
});

describe("TC-041: chờ khoá dòng > 5 s → 503 SERVER_BUSY", () => {
  it("503, đơn vẫn CONFIRMED; gửi lại → 200", async () => {
    await waitForNoLockWaits();
    const d = await mkD101(w);
    const lock = await lockBooking(d.id);
    let res: request.Response;
    try {
      res = await postCheckIn(w.NV.cookie, d.id);
    } finally {
      await lock.release();
    }
    expect(res.status).toBe(503);
    expect(codeOf(res)).toBe("SERVER_BUSY");
    expect((await staffRowOf(d.id)).status).toBe("CONFIRMED");
    expect((await postCheckIn(w.NV.cookie, d.id)).status).toBe(200);
  });
});

describe("TC-053: danh sách cụm và lịch chỉ đọc, không chờ khoá", () => {
  it("giữ khoá courts của A, dòng đơn, staff_venues của NV → V, S 200 < 1 s; không ghi gì", async () => {
    await waitForNoLockWaits();
    const d = await mkD101(w);
    const before = await staffRowOf(d.id);
    const count0 = await prisma.booking.count();
    const lock = await hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE venue_id = ${w.A.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${d.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT user_id FROM staff_venues WHERE user_id = ${w.NV.user.id} FOR UPDATE`;
    });
    try {
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const v = await getStaffVenues(w.NV.cookie);
        const s = await getSchedule(w.NV.cookie, w.A.slug);
        expect(performance.now() - t0).toBeLessThan(FAST_MS);
        expect(v.status).toBe(200);
        expect(s.status).toBe(200);
        const item = s.body.data.courts
          .flatMap((c: { bookings: Array<{ id: number; status: string }> }) => c.bookings)
          .find((b: { id: number }) => b.id === d.id);
        expect(item.status).toBe("CONFIRMED");
      }
    } finally {
      await lock.release();
    }
    expect(await prisma.booking.count()).toBe(count0);
    expect(await staffRowOf(d.id)).toEqual(before);
  });
});

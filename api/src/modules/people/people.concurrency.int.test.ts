import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { postCancel, rowOf } from "../../../test/adminBookingFixtures";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  fire,
  hold,
  lockWaitCount,
  waitForLockWaits,
  waitForNoLockWaits,
} from "../../../test/lockFixtures";
import { cancelMine } from "../../../test/meFixtures";
import {
  CS,
  LOGIN,
  ME,
  MINUTE,
  N0,
  type PeopleWorld,
  SC,
  SP,
  SS,
  SV,
  accountOf,
  assign,
  deactivateBody,
  loginAs,
  mkB,
  peopleWorld,
  person,
  plus,
  testEmail,
  vn,
} from "../../../test/peopleFixtures";
import { deferred } from "../../../test/pricingFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createBookingSchema } from "../bookings/booking.schema";
import { createBooking } from "../bookings/booking.service";
import { createRecurringSchema } from "../recurring/recurring.schema";
import { createRecurring } from "../recurring/recurring.service";

// people đồng thời (test-cases mục 15, design 3.3, ADR-0012): TC-100..TC-113. Ca "(tất định)": giữ
// khoá trong transaction của test, poll innodb_trx tới khi request LOCK WAIT rồi mới nhả. Ca ngẫu
// nhiên: ROUNDS vòng, dữ liệu mới mỗi vòng, kiểm DB sau mỗi vòng. Cuối file: 0 lần thử lại deadlock.

const ROUNDS = 10;
let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
  resetDeadlockRetryCount();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await waitForNoLockWaits();
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Transaction test giữ khoá; `release(beforeCommit)` chạy thêm câu trong CÙNG transaction rồi commit
const holdThen = async (lockSql: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
  const held = deferred();
  const go = deferred();
  let then: (tx: Prisma.TransactionClient) => Promise<unknown> = async () => undefined;
  const holder = prisma.$transaction(
    async (tx) => {
      await lockSql(tx);
      held.resolve();
      await go.promise;
      await then(tx);
    },
    { timeout: 20_000 },
  );
  await held.promise;
  return {
    release: async (beforeCommit?: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
      if (beforeCommit) then = beforeCommit;
      go.resolve();
      await holder;
    },
  };
};

const lockUser = (id: number) => (tx: Prisma.TransactionClient) =>
  tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
const futureOf = (userId: number) =>
  prisma.booking.count({
    where: {
      userId,
      status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
      startAt: { gt: N0 },
    },
  });
const customer = (name: string) => person(Role.CUSTOMER, `${name} ${Math.random()}`);

describe("people TC-100, TC-101: tất định quanh khoá users", () => {
  it("people TC-100: ngừng commit trước câu khoá khách → createBooking / createRecurring 401, 0 đơn, khoá sân nhả", async () => {
    for (const kind of ["booking", "recurring"] as const) {
      const kb = await customer("KB100");
      const h = await holdThen(lockUser(kb.user.id));
      const run =
        kind === "booking"
          ? createBooking(
              kb.user.id,
              createBookingSchema.parse(bookingBody(w.A1.id, "2026-11-27", "10:00")),
            )
          : createRecurring(
              kb.user.id,
              createRecurringSchema.parse(seriesBody(w.A2.id, "2026-11-27", "10:00", 60, 2)),
            );
      const settled = run.then(
        () => null,
        (e: unknown) => e,
      );
      expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
      await h.release(
        (tx) =>
          tx.$executeRaw`UPDATE users SET is_active = false, token_version = token_version + 1 WHERE id = ${kb.user.id}`,
      );
      expect(await settled).toMatchObject({ status: 401, code: "SESSION_EXPIRED" });
      expect(await prisma.booking.count({ where: { userId: kb.user.id } })).toBe(0);
      expect(await prisma.recurringBooking.count({ where: { userId: kb.user.id } })).toBe(0);
      // Khoá sân đã nhả: khách khác đặt ngay được
      const other = await customer("KO100");
      const court = kind === "booking" ? w.A1.id : w.A2.id;
      const ok = await postBookingBody(other.cookie, bookingBody(court, "2026-11-27", "10:00"));
      expect(ok.status).toBe(201);
      await prisma.booking.update({
        where: { id: ok.body.data.id },
        data: { status: "CANCELLED" },
      });
    }
  });

  it("people TC-101: đơn tạo khi đang giữ users → ngừng kèm huỷ chờ rồi huỷ luôn đơn mới; không huỷ thì giữ", async () => {
    for (const cancel of [true, false]) {
      const kb = await customer("KB101");
      const h = await holdThen(lockUser(kb.user.id));
      const cs = fire(CS(w.QL.cookie, kb.user.id, cancel ? deactivateBody() : { isActive: false }));
      expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
      let newId = 0;
      await h.release(async (tx) => {
        newId = (
          await tx.booking.create({
            data: {
              userId: kb.user.id,
              courtId: w.B1.id,
              startAt: vn("2026-11-28", "08:00"),
              endAt: vn("2026-11-28", "09:00"),
              totalPrice: "100000",
              status: BookingStatus.CONFIRMED,
            },
          })
        ).id;
      });
      const res = await cs;
      expect(res.status).toBe(200);
      const row = await rowOf(newId);
      if (cancel) {
        expect(res.body.data.cancelledCount).toBe(1);
        expect(row).toMatchObject({ status: "CANCELLED", cancelledBy: CancelActor.ADMIN });
      } else {
        expect(res.body.data.cancelledCount).toBe(0);
        expect(row.status).toBe("CONFIRMED");
      }
    }
  });
});

describe("people TC-102, TC-103: Promise.all đặt sân / đặt chuỗi ‖ ngừng kèm huỷ", () => {
  it(`people TC-102: B × 5 ‖ CS kèm huỷ (${ROUNDS} vòng)`, async () => {
    const slots: Array<[number, string]> = [
      [w.A1.id, "08:00"],
      [w.A1.id, "10:00"],
      [w.A2.id, "08:00"],
      [w.A2.id, "10:00"],
      [w.B1.id, "08:00"],
    ];
    for (let r = 0; r < ROUNDS; r++) {
      const kb = await customer("KB102");
      for (let i = 0; i < 3; i++) {
        await mkB({ userId: kb.user.id, courtId: w.B1.id, startAt: vn("2026-11-30", `1${i}:00`) });
      }
      const cookie = await loginAs(kb.user.email);
      const results = await Promise.all([
        ...slots.map(([court, t]) =>
          fire(postBookingBody(cookie, bookingBody(court, "2026-11-27", t))),
        ),
        fire(CS(w.QL.cookie, kb.user.id, deactivateBody())),
      ]);
      const cs = results.pop()!;
      expect(cs.status).toBe(200);
      for (const b of results) expect([201, 401]).toContain(b.status);
      const created = results.filter((b) => b.status === 201).length;
      expect(cs.body.data.cancelledCount).toBe(3 + created);
      expect(await futureOf(kb.user.id)).toBe(0);
    }
  });

  it(`people TC-103: RB 2 tuần ‖ CS kèm huỷ (${ROUNDS} vòng)`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const kb = await customer("KB103");
      const cookie = await loginAs(kb.user.email);
      const [rb, cs] = await Promise.all([
        fire(postRecurring(cookie, seriesBody(w.A2.id, "2026-11-28", "14:00", 60, 4))),
        fire(CS(w.QL.cookie, kb.user.id, deactivateBody())),
      ]);
      expect(cs.status).toBe(200);
      expect([201, 401]).toContain(rb.status);
      expect(cs.body.data.cancelledCount).toBe(rb.status === 201 ? 4 : 0);
      expect(await futureOf(kb.user.id)).toBe(0);
    }
  });
});

describe("people TC-104, TC-105: ngừng kèm huỷ ‖ huỷ / check-in một đơn", () => {
  it(`people TC-104: CS ‖ khách tự huỷ, CS ‖ Quản lý khác huỷ hộ (${ROUNDS} vòng mỗi loại)`, async () => {
    for (const other of ["customer", "admin"] as const) {
      for (let r = 0; r < ROUNDS; r++) {
        const kb = await customer("KB104");
        const d = await mkB({
          userId: kb.user.id,
          courtId: w.B1.id,
          startAt: vn("2026-11-29", "15:00"),
        });
        const kbCookie = await loginAs(kb.user.email);
        const [cs, c] = await Promise.all([
          fire(CS(w.QL.cookie, kb.user.id, deactivateBody())),
          fire(
            other === "customer"
              ? cancelMine(kbCookie, d.id)
              : postCancel(w.QL2.cookie, d.id, { reason: "Sân hỏng lưới" }),
          ),
        ]);
        expect(cs.status).toBe(200);
        const row = await rowOf(d.id);
        expect(row.status).toBe("CANCELLED");
        if (cs.body.data.cancelledCount === 1) {
          expect(row.cancelledById).toBe(w.QL.user.id);
          expect([409, 401]).toContain(c.status);
        } else {
          expect(c.status).toBe(200);
          if (other === "customer") expect(row.cancelledBy).toBe(CancelActor.CUSTOMER);
          else expect(row.cancelledById).toBe(w.QL2.user.id);
        }
      }
    }
  });

  it(`people TC-105: CS ‖ nhân viên check-in (${ROUNDS} vòng)`, async () => {
    const nv = await person(Role.STAFF, "NV105");
    await assign(nv.user.id, [w.A.id]);
    for (let r = 0; r < ROUNDS; r++) {
      const kb = await customer("KB105");
      const d = await mkB({
        userId: kb.user.id,
        courtId: w.A1.id,
        startAt: plus(N0, (10 + r) * MINUTE),
        minutes: 1,
      });
      const [cs, k] = await Promise.all([
        fire(CS(w.QL.cookie, kb.user.id, deactivateBody())),
        fire(postCheckIn(nv.cookie, d.id)),
      ]);
      expect(cs.status).toBe(200);
      const row = await rowOf(d.id);
      if (row.status === "CHECKED_IN") {
        expect(k.status).toBe(200);
        expect(cs.body.data.cancelledCount).toBe(0);
        expect(row.cancelledAt).toBeNull();
      } else {
        expect(row.status).toBe("CANCELLED");
        expect(k.status).toBe(409);
        expect(k.body.error.code).toBe("BOOKING_ALREADY_CANCELLED");
        expect(row.checkedInAt).toBeNull();
      }
    }
  });
});

describe("people TC-106: ngừng kèm huỷ không xin khoá courts / venues / staff_venues (tất định)", () => {
  it("giữ courts, venues, staff_venues FOR UPDATE → CS 200 < 1 s, không LOCK WAIT", async () => {
    const kb = await customer("KB106");
    await mkB({ userId: kb.user.id, courtId: w.A1.id, startAt: vn("2026-11-29", "06:00") });
    await mkB({ userId: kb.user.id, courtId: w.B1.id, startAt: vn("2026-11-29", "06:00") });
    const h = await hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE id IN (${w.A1.id}, ${w.B1.id}) FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM venues WHERE id IN (${w.A.id}, ${w.B.id}) FOR UPDATE`;
      await tx.$queryRaw`SELECT user_id FROM staff_venues WHERE venue_id IN (${w.A.id}, ${w.B.id}) FOR UPDATE`;
    });
    try {
      const t0 = performance.now();
      const res = await CS(w.QL.cookie, kb.user.id, deactivateBody());
      const ms = performance.now() - t0;
      expect(res.status).toBe(200);
      expect(res.body.data.cancelledCount).toBe(2);
      expect(ms).toBeLessThan(1000);
      expect(await lockWaitCount()).toBe(0);
    } finally {
      await h.release();
    }
  });
});

describe("people TC-107: hai Quản lý cùng đổi trạng thái", () => {
  it(`(a) cùng ngừng, (b) cùng mở, (c) ngừng kèm huỷ ‖ không huỷ, (d) ngừng ‖ mở (${ROUNDS} vòng)`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const nv = await person(Role.STAFF, `NV107 ${r}`);
      const tv = (await accountOf(nv.user.id)).tokenVersion;
      const a = await Promise.all([
        fire(SS(w.QL.cookie, nv.user.id, { isActive: false })),
        fire(SS(w.QL2.cookie, nv.user.id, { isActive: false })),
      ]);
      expect(a.map((x) => x.status).sort()).toEqual([200, 409]);
      expect((await accountOf(nv.user.id)).tokenVersion).toBe(tv + 1);

      const b = await Promise.all([
        fire(SS(w.QL.cookie, nv.user.id, { isActive: true })),
        fire(SS(w.QL2.cookie, nv.user.id, { isActive: true })),
      ]);
      expect(b.map((x) => x.status).sort()).toEqual([200, 409]);

      const kb = await customer("KB107");
      const d = await mkB({
        userId: kb.user.id,
        courtId: w.B1.id,
        startAt: vn("2026-12-01", "06:00"),
      });
      const before = await rowOf(d.id);
      const [withCancel, without] = await Promise.all([
        fire(CS(w.QL.cookie, kb.user.id, deactivateBody())),
        fire(CS(w.QL2.cookie, kb.user.id, { isActive: false })),
      ]);
      expect([withCancel.status, without.status].sort()).toEqual([200, 409]);
      if (withCancel.status === 200) {
        expect((await rowOf(d.id)).cancelledById).toBe(w.QL.user.id);
      } else {
        expect(await rowOf(d.id)).toEqual(before);
      }

      const nv2 = await person(Role.STAFF, `NV107d ${r}`);
      const [off, on] = await Promise.all([
        fire(SS(w.QL.cookie, nv2.user.id, { isActive: false })),
        fire(SS(w.QL2.cookie, nv2.user.id, { isActive: true })),
      ]);
      expect(off.status).toBe(200);
      expect([200, 409]).toContain(on.status);
      expect((await accountOf(nv2.user.id)).isActive).toBe(on.status === 200);
    }
  });
});

describe("people TC-108, TC-109: gán cụm đồng thời", () => {
  it("people TC-108: tất định – người được khoá sau ghi đè cả danh sách", async () => {
    const nv = await person(Role.STAFF, "NV108");
    const h = await hold(lockUser(nv.user.id));
    const first = fire(SV(w.QL.cookie, nv.user.id, { venueIds: [w.A.id] }));
    expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
    const second = fire(SV(w.QL2.cookie, nv.user.id, { venueIds: [w.B.id] }));
    expect(await waitForLockWaits(2)).toBeGreaterThanOrEqual(2);
    await h.release();
    const [r1, r2] = await Promise.all([first, second]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const final = (await accountOf(nv.user.id)).venues;
    expect(final).toEqual([w.B.id]);
    expect(r2.body.data.venues.map((v: { id: number }) => v.id)).toEqual(final);
  });

  it(`people TC-108: ngẫu nhiên – cuối cùng đúng một danh sách đã gửi (${ROUNDS} vòng)`, async () => {
    const sort = (xs: number[]) => [...xs].sort((a, b) => a - b);
    const lists = [[w.A.id], sort([w.A.id, w.B.id]), []];
    for (let r = 0; r < ROUNDS; r++) {
      const nv = await person(Role.STAFF, `NV108r ${r}`);
      const res = await Promise.all(
        lists.map((venueIds, i) =>
          fire(SV([w.QL, w.QL2, w.QL][i]!.cookie, nv.user.id, { venueIds })),
        ),
      );
      for (const x of res) expect(x.status).toBe(200);
      const final = (await accountOf(nv.user.id)).venues;
      expect(lists.map((l) => JSON.stringify(l))).toContain(JSON.stringify(final));
    }
  });

  it("people TC-109: cụm bị ngừng commit trước → SV / SC 422; SV commit trước → ngừng cụm chờ, gán giữ", async () => {
    const C = await prisma.venue.create({
      data: {
        name: `${w.run} Cụm C`,
        slug: `qa-c-${Math.random().toString(36).slice(2, 8)}`,
        address: "x",
        openTime: "06:00",
        closeTime: "22:00",
      },
    });
    const nv = await person(Role.STAFF, "NV109");
    for (const send of [
      () => SV(w.QL.cookie, nv.user.id, { venueIds: [C.id] }),
      () => SC(w.QL.cookie, { name: "Trần Bình", email: testEmail("c109"), venueIds: [C.id] }),
    ]) {
      await prisma.venue.update({ where: { id: C.id }, data: { isActive: true } });
      const h = await holdThen(
        (tx) => tx.$queryRaw`SELECT id FROM venues WHERE id = ${C.id} FOR UPDATE`,
      );
      const p = fire(send());
      expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
      await h.release(
        (tx) => tx.$executeRaw`UPDATE venues SET is_active = false WHERE id = ${C.id}`,
      );
      const res = await p;
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("VENUE_INACTIVE");
    }
    expect((await accountOf(nv.user.id)).venues).toEqual([]);

    // (b) SV đang giữ venues FOR SHARE (mô phỏng bằng transaction test) → ngừng cụm phải chờ
    await prisma.venue.update({ where: { id: C.id }, data: { isActive: true } });
    expect((await SV(w.QL.cookie, nv.user.id, { venueIds: [C.id] })).status).toBe(200);
    const h = await hold((tx) => tx.$queryRaw`SELECT id FROM venues WHERE id = ${C.id} FOR SHARE`);
    const stop = fire(prisma.venue.update({ where: { id: C.id }, data: { isActive: false } }));
    expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
    await h.release();
    await stop;
    expect((await accountOf(nv.user.id)).venues).toEqual([C.id]);
    await prisma.staffVenue.deleteMany({ where: { venueId: C.id } });
    await prisma.venue.delete({ where: { id: C.id } });
  });
});

describe("people TC-110, TC-111, TC-112", () => {
  it("people TC-110: cùng email song song → [201, 409], đúng 1 dòng, không staff_venues mồ côi", async () => {
    const e1 = testEmail("dup");
    const r = await Promise.all([
      fire(SC(w.QL.cookie, { name: "Trần Bình", email: e1, venueIds: [w.A.id] })),
      fire(SC(w.QL2.cookie, { name: "Trần Bình", email: e1, venueIds: [w.B.id] })),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    const u = await prisma.user.findMany({ where: { email: e1 } });
    expect(u).toHaveLength(1);
    expect(await prisma.staffVenue.count({ where: { userId: u[0]!.id } })).toBe(1);
    const e2 = testEmail("dup2");
    const r2 = await Promise.all([
      fire(SC(w.QL.cookie, { name: "Trần Bình", email: e2 })),
      fire(
        request(app)
          .post("/api/auth/register")
          .send({ name: "Người lạ", email: e2, password: "abcd1234", confirmPassword: "abcd1234" }),
      ),
    ]);
    expect(r2.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email: e2 } })).toBe(1);
  });

  it("people TC-111 (b)(c): đặt lại ‖ ngừng → tv +2; đăng nhập ‖ ngừng → không có phiên sống", async () => {
    const nv = await person(Role.STAFF, "NV111");
    const tv = (await accountOf(nv.user.id)).tokenVersion;
    const [sp, ss] = await Promise.all([
      fire(SP(w.QL.cookie, nv.user.id)),
      fire(SS(w.QL2.cookie, nv.user.id, { isActive: false })),
    ]);
    expect([sp.status, ss.status]).toEqual([200, 200]);
    const acc = await accountOf(nv.user.id);
    expect(acc).toMatchObject({ isActive: false, tokenVersion: tv + 2 });
    expect((await LOGIN(nv.user.email, sp.body.data.temporaryPassword)).status).toBe(403);

    for (let r = 0; r < ROUNDS; r++) {
      const nvr = await person(Role.STAFF, `NV111c ${r}`);
      const [login] = await Promise.all([
        fire(LOGIN(nvr.user.email)),
        fire(SS(w.QL.cookie, nvr.user.id, { isActive: false })),
      ]);
      if (login.status === 200) {
        const cookie = (login.get("Set-Cookie") ?? [])[0]?.split(";")[0];
        expect((await ME(cookie)).status).toBe(401);
      } else {
        expect(login.status).toBe(403);
      }
    }
  });

  it(`people TC-112: ngừng nhân viên ‖ check-in của chính họ (${ROUNDS} vòng)`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const nv = await person(Role.STAFF, `NV112 ${r}`);
      await assign(nv.user.id, [w.A.id]);
      const cookie = await loginAs(nv.user.email);
      const d1 = await mkB({
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: plus(N0, 5 * MINUTE),
        minutes: 1,
      });
      const d2 = await mkB({
        userId: w.KA.user.id,
        courtId: w.A2.id,
        startAt: plus(N0, 5 * MINUTE),
        minutes: 1,
      });
      const [, k] = await Promise.all([
        fire(SS(w.QL.cookie, nv.user.id, { isActive: false })),
        fire(postCheckIn(cookie, d1.id)),
      ]);
      expect([200, 401]).toContain(k.status);
      expect((await postCheckIn(cookie, d2.id)).status).toBe(401);
    }
  });
});

describe("people TC-113: chờ khoá > 5 s → 503 SERVER_BUSY", () => {
  it(
    "giữ users(KB) → CS kèm huỷ 503; giữ venues(A) → SC 503; nhả rồi gửi lại thành công",
    { timeout: 40_000 },
    async () => {
      const kb = await customer("KB113");
      const d = await mkB({
        userId: kb.user.id,
        courtId: w.B1.id,
        startAt: vn("2026-12-02", "06:00"),
      });
      const acc = await accountOf(kb.user.id);
      const h1 = await hold(lockUser(kb.user.id));
      const busy = await CS(w.QL.cookie, kb.user.id, deactivateBody());
      await h1.release();
      expect(busy.status).toBe(503);
      expect(busy.body.error.code).toBe("SERVER_BUSY");
      expect(await accountOf(kb.user.id)).toEqual(acc);
      expect((await rowOf(d.id)).status).toBe("CONFIRMED");
      expect((await CS(w.QL.cookie, kb.user.id, deactivateBody())).status).toBe(200);

      const users = await prisma.user.count();
      const h2 = await hold(
        (tx) => tx.$queryRaw`SELECT id FROM venues WHERE id = ${w.A.id} FOR UPDATE`,
      );
      const busy2 = await SC(w.QL.cookie, {
        name: "Trần Bình",
        email: testEmail("busy"),
        venueIds: [w.A.id],
      });
      await h2.release();
      expect(busy2.status).toBe(503);
      expect(await prisma.user.count()).toBe(users);
      expect(
        (
          await SC(w.QL.cookie, {
            name: "Trần Bình",
            email: testEmail("busy2"),
            venueIds: [w.A.id],
          })
        ).status,
      ).toBe(201);
    },
  );
});

// QA bổ sung (D-13): ca TẤT ĐỊNH cả hai thứ tự cho TC-104, TC-105 và TC-111 (a).
//   "Bên kia trước": giữ users(KB) FOR UPDATE → CS chờ ở câu UPDATE users; bên kia (một câu UPDATE
//   bookings autocommit, không khoá users) chạy xong; nhả → CS thấy D đã đổi, không đụng D.
//   "CS trước": giữ bookings(D) FOR UPDATE; CS tới trước (đã giữ users, chờ D), bên kia tới sau; nhả →
//   InnoDB cấp khoá theo thứ tự chờ (FIFO, cùng trọng số) → CS huỷ D, bên kia thấy CANCELLED.
const lockBooking = (id: number) => (tx: Prisma.TransactionClient) =>
  tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id} FOR UPDATE`;

describe("people TC-104, TC-105, TC-111 (a): tất định cả hai thứ tự (QA bổ sung)", () => {
  it("people TC-104 tất định: khách tự huỷ / Quản lý khác huỷ hộ trước CS, và CS trước", async () => {
    for (const other of ["customer", "admin"] as const) {
      for (const order of ["other-first", "cs-first"] as const) {
        const kb = await customer(`KB104d ${other} ${order}`);
        const d = await mkB({
          userId: kb.user.id,
          courtId: w.B1.id,
          startAt: vn("2026-11-29", "15:00"),
        });
        const kbCookie = await loginAs(kb.user.email);
        const sendOther = () =>
          fire(
            other === "customer"
              ? cancelMine(kbCookie, d.id)
              : postCancel(w.QL2.cookie, d.id, { reason: "Sân hỏng lưới" }),
          );
        await waitForNoLockWaits();
        let cs: Promise<request.Response>;
        let c: request.Response;
        if (order === "other-first") {
          const h = await hold(lockUser(kb.user.id));
          cs = fire(CS(w.QL.cookie, kb.user.id, deactivateBody()));
          expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
          c = await sendOther(); // D không bị khoá → xong ngay
          await h.release();
        } else {
          const h = await hold(lockBooking(d.id));
          cs = fire(CS(w.QL.cookie, kb.user.id, deactivateBody()));
          expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
          const cp = sendOther();
          expect(await waitForLockWaits(2)).toBeGreaterThanOrEqual(2);
          await h.release();
          c = await cp;
        }
        const csRes = await cs;
        expect(csRes.status).toBe(200);
        const row = await rowOf(d.id);
        expect(row.status).toBe("CANCELLED");
        if (order === "other-first") {
          expect(c.status).toBe(200);
          expect(csRes.body.data.cancelledCount).toBe(0);
          if (other === "customer") {
            expect(row).toMatchObject({ cancelledBy: CancelActor.CUSTOMER, cancelReason: null });
          } else {
            expect(row).toMatchObject({
              cancelledBy: CancelActor.ADMIN,
              cancelledById: w.QL2.user.id,
              cancelReason: "Sân hỏng lưới",
            });
          }
        } else {
          expect(csRes.body.data.cancelledCount).toBe(1);
          expect(row).toMatchObject({
            cancelledBy: CancelActor.ADMIN,
            cancelledById: w.QL.user.id,
            cancelReason: "Khách giữ sân hàng loạt",
          });
          // Khách: requireAuth đọc không khoá trước khi CS commit → qua, rồi UPDATE thấy CANCELLED
          expect(c.status).toBe(409);
          expect(c.body.error.code).toBe("BOOKING_ALREADY_CANCELLED");
        }
      }
    }
  });

  it("people TC-105 tất định: check-in trước CS, và CS trước check-in", async () => {
    const nv = await person(Role.STAFF, "NV105d");
    await assign(nv.user.id, [w.A.id]);
    let i = 0;
    for (const order of ["checkin-first", "cs-first"] as const) {
      const kb = await customer(`KB105d ${order}`);
      const d = await mkB({
        userId: kb.user.id,
        courtId: w.A1.id,
        startAt: plus(N0, (20 + i++) * MINUTE),
        minutes: 1,
      });
      await waitForNoLockWaits();
      let cs: Promise<request.Response>;
      let k: request.Response;
      if (order === "checkin-first") {
        const h = await hold(lockUser(kb.user.id));
        cs = fire(CS(w.QL.cookie, kb.user.id, deactivateBody()));
        expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
        k = await postCheckIn(nv.cookie, d.id);
        await h.release();
      } else {
        const h = await hold(lockBooking(d.id));
        cs = fire(CS(w.QL.cookie, kb.user.id, deactivateBody()));
        expect(await waitForLockWaits(1)).toBeGreaterThanOrEqual(1);
        const kp = fire(postCheckIn(nv.cookie, d.id));
        expect(await waitForLockWaits(2)).toBeGreaterThanOrEqual(2);
        await h.release();
        k = await kp;
      }
      const csRes = await cs;
      expect(csRes.status).toBe(200);
      const row = await rowOf(d.id);
      if (order === "checkin-first") {
        expect(k.status).toBe(200);
        expect(csRes.body.data.cancelledCount).toBe(0);
        expect(row.status).toBe("CHECKED_IN");
        expect(row.cancelledAt).toBeNull();
      } else {
        expect(csRes.body.data.cancelledCount).toBe(1);
        expect(row.status).toBe("CANCELLED");
        expect(row.checkedInAt).toBeNull();
        expect(k.status).toBe(409);
        expect(k.body.error.code).toBe("BOOKING_ALREADY_CANCELLED");
      }
    }
  });

  // Nhân viên tự đổi mật khẩu (my-account): đọc tv không khoá, bcrypt, rồi UPDATE … WHERE tv = tv cũ.
  // Đặt lại mật khẩu: một câu UPDATE không điều kiện tv. Mọi thứ tự → chỉ mật khẩu tạm dùng được,
  // mật khẩu nhân viên tự chọn không bao giờ còn dùng được cùng lúc, mọi phiên trước vòng chết.
  const NEW_PW = "Moi12345x";
  const changePw = (cookie: string) =>
    request(app)
      .post("/api/me/password")
      .set("Cookie", cookie)
      .send({ currentPassword: "abcd1234", newPassword: NEW_PW, confirmPassword: NEW_PW });
  const sessionOf = (res: request.Response) =>
    ([] as string[]).concat(res.get("Set-Cookie") ?? [])[0]?.split(";")[0];

  const checkAfter = async (
    nvEmail: string,
    oldCookie: string,
    sp: request.Response,
    pw: request.Response,
  ) => {
    expect(sp.status).toBe(200);
    expect([204, 401, 409]).toContain(pw.status);
    if (pw.status === 409) expect(pw.body.error.code).toBe("PASSWORD_CHANGE_CONFLICT");
    const temp = sp.body.data.temporaryPassword as string;
    expect((await LOGIN(nvEmail, temp)).status).toBe(200);
    expect((await LOGIN(nvEmail, NEW_PW)).status).toBe(401);
    expect((await LOGIN(nvEmail, "abcd1234")).status).toBe(401);
    expect((await ME(oldCookie)).status).toBe(401);
    const fresh = pw.status === 204 ? sessionOf(pw) : undefined;
    if (fresh) expect((await ME(fresh)).status).toBe(401);
  };

  it("people TC-111 (a) tất định: tự đổi trước rồi đặt lại; đặt lại trước rồi tự đổi", async () => {
    for (const order of ["self-first", "reset-first"] as const) {
      const nv = await person(Role.STAFF, `NV111a ${order}`);
      const cookie = await loginAs(nv.user.email);
      await waitForNoLockWaits();
      const h = await hold(lockUser(nv.user.id));
      const first = fire(order === "self-first" ? changePw(cookie) : SP(w.QL.cookie, nv.user.id));
      expect(await waitForLockWaits(1, 5_000)).toBeGreaterThanOrEqual(1);
      const second = fire(order === "self-first" ? SP(w.QL.cookie, nv.user.id) : changePw(cookie));
      expect(await waitForLockWaits(2, 5_000)).toBeGreaterThanOrEqual(2);
      await h.release();
      const [a, b] = await Promise.all([first, second]);
      const [sp, pw] = order === "self-first" ? [b, a] : [a, b];
      if (order === "self-first") expect(pw.status).toBe(204);
      else expect(pw.status).toBe(409);
      await checkAfter(nv.user.email, cookie, sp, pw);
    }
  });

  it(`people TC-111 (a) ngẫu nhiên: Promise.all đặt lại ‖ tự đổi (${ROUNDS} vòng)`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const nv = await person(Role.STAFF, `NV111ar ${r}`);
      const cookie = await loginAs(nv.user.email);
      const [sp, pw] = await Promise.all([
        fire(SP(w.QL.cookie, nv.user.id)),
        fire(changePw(cookie)),
      ]);
      await checkAfter(nv.user.email, cookie, sp, pw);
    }
  });
});

describe("Không deadlock", () => {
  it("0 lần thử lại deadlock trong cả file", () => {
    expect(getDeadlockRetryCount()).toBe(0);
  });
});

import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { bookingBody, createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine } from "../../../test/meFixtures";
import {
  type MoveWorld,
  N0,
  expectNoOverlap,
  mkB,
  mkD123,
  moveBody,
  moveWorld,
  plus,
  postMove,
  postUndo,
  vn,
} from "../../../test/moveFixtures";
import { putDay, r } from "../../../test/pricingFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { deactivateBody, CS } from "../../../test/peopleFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd đồng thời (BR-07, ADR-0001): TC-085..TC-097. Mỗi vòng dùng đơn mới; Promise.all
// các request thật; sau mỗi vòng kiểm không đơn nào chồng giờ và withDeadlockRetry 0 lần.

const ROUNDS = 20;
let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
const codeOf = (res: request.Response): string | undefined => res.body?.error?.code;
const statuses = (rs: request.Response[]) => rs.map((x) => x.status).sort((a, b) => a - b);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  resetDeadlockRetryCount();
});
afterEach(async () => {
  vi.useRealTimers();
  await expectNoOverlap(courtIds());
  expect(getDeadlockRetryCount()).toBe(0);
  await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
  await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const countHolding = (courtId: number, startAt: Date) =>
  prisma.booking.count({
    where: { courtId, startAt, status: { not: BookingStatus.CANCELLED } },
  });

describe("TC-085, TC-086: hai / nhiều đơn khác nhau dời vào cùng một khung", () => {
  it(`TC-085: ×${ROUNDS} – đúng 1 thành công, 1 BOOKING_CONFLICT`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await mkD123(w);
      const b = await mkB({
        userId: w.KB.user.id,
        courtId: w.A5.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const dest = to(w.A2.id, "2026-12-10", "18:00");
      const res = await Promise.all([
        postMove(w.QL.cookie, a.id, moveBody(a, dest)),
        postMove(w.QL2.cookie, b.id, moveBody(b, dest)),
      ]);
      expect(statuses(res)).toEqual([200, 409]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["BOOKING_CONFLICT"]);
      expect(await countHolding(w.A2.id, vn("2026-12-10", "18:00"))).toBe(1);
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-086: 5 đơn cùng dời vào một khung → 1 thành công, 4 BOOKING_CONFLICT, không 5xx", async () => {
    const bookings = [];
    for (const time of ["06:00", "08:00", "10:00", "12:00", "14:00"]) {
      bookings.push(await mkD123(w, { startAt: vn("2026-12-09", time) }));
    }
    const dest = to(w.A2.id, "2026-12-10", "18:00");
    const res = await Promise.all(
      bookings.map((b) => postMove(w.QL.cookie, b.id, moveBody(b, dest))),
    );
    expect(statuses(res)).toEqual([200, 409, 409, 409, 409]);
    expect(res.filter((x) => x.status === 409).every((x) => codeOf(x) === "BOOKING_CONFLICT")).toBe(
      true,
    );
    expect(await countHolding(w.A2.id, vn("2026-12-10", "18:00"))).toBe(1);
  });
});

describe("TC-087, TC-088: dời chéo hai sân", () => {
  it(`TC-087: ×${ROUNDS} không xung đột → cả hai 200, không deadlock`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const a = await mkB({
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const b = await mkB({
        userId: w.KB.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const res = await Promise.all([
        postMove(w.QL.cookie, a.id, moveBody(a, to(w.A2.id, "2026-12-09", "20:00"))),
        postMove(w.QL2.cookie, b.id, moveBody(b, to(w.A1.id, "2026-12-09", "20:00"))),
      ]);
      expect(statuses(res)).toEqual([200, 200]);
      expect(getDeadlockRetryCount()).toBe(0);
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-088: hoán đổi sân cùng giờ → cả hai 409 BOOKING_CONFLICT, vị trí không đổi", async () => {
    for (let i = 0; i < 5; i++) {
      const a = await mkB({
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const b = await mkB({
        userId: w.KB.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const res = await Promise.all([
        postMove(w.QL.cookie, a.id, moveBody(a, to(w.A2.id, "2026-12-09", "18:00"))),
        postMove(w.QL2.cookie, b.id, moveBody(b, to(w.A1.id, "2026-12-09", "18:00"))),
      ]);
      expect(res.map((x) => x.status)).toEqual([409, 409]);
      expect(res.map(codeOf)).toEqual(["BOOKING_CONFLICT", "BOOKING_CONFLICT"]);
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: a.id } })).courtId).toBe(
        w.A1.id,
      );
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).courtId).toBe(
        w.A2.id,
      );
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-089: dời ∥ khách đặt sân đúng khung đó", () => {
  it(`×${ROUNDS}, đổi thứ tự khởi động: đúng 1 thành công, bên thua 409 BOOKING_CONFLICT`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const customer = await createCustomer({ name: `Khách đặt ${i}` });
      const dest = to(w.A2.id, "2026-12-10", "18:00");
      const book = () =>
        postBookingBody(
          customer.cookie,
          bookingBody(w.A2.id, "2026-12-10", "18:00", 90, { expectedPrice: "300000" }),
        );
      const move = () => postMove(w.QL.cookie, d.id, moveBody(d, dest));
      const res = await (i % 2 === 0
        ? Promise.all([move(), book()])
        : Promise.all([book(), move()]));
      const ok = res.filter((x) => x.status === 200 || x.status === 201);
      const lost = res.filter((x) => x.status === 409);
      expect(ok).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect(codeOf(lost[0]!)).toBe("BOOKING_CONFLICT");
      expect(await countHolding(w.A2.id, vn("2026-12-10", "18:00"))).toBe(1);
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-090: hai Quản lý cùng dời một đơn", () => {
  it("1 thành công, bên kia 409 BOOKING_CHANGED; chỉ 1 dòng MOVE", async () => {
    for (let i = 0; i < 5; i++) {
      const d = await mkD123(w);
      const res = await Promise.all([
        postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00"))),
        postMove(w.QL2.cookie, d.id, moveBody(d, to(w.A5.id, "2026-12-11", "18:00"))),
      ]);
      expect(statuses(res)).toEqual([200, 409]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["BOOKING_CHANGED"]);
      expect(await prisma.bookingMove.count({ where: { bookingId: d.id, kind: "MOVE" } })).toBe(1);
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-091, TC-092: dời ∥ huỷ / check-in cùng đơn", () => {
  it(`TC-091: ×${ROUNDS} khách huỷ ∥ dời → nhất quán, không deadlock`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const [move, cancel] = await Promise.all([
        postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00"))),
        cancelMine(w.KA.cookie, d.id),
      ]);
      expect(cancel.status).toBe(200);
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
      expect(row.status).toBe(BookingStatus.CANCELLED);
      if (move.status === 200) {
        expect(row.courtId).toBe(w.A2.id); // dời trước, huỷ sau: huỷ ở chỗ mới
      } else {
        expect(move.status).toBe(409);
        expect(codeOf(move)).toBe("BOOKING_CHANGED");
        expect(row.courtId).toBe(w.A1.id);
      }
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-092: nhân viên check-in ∥ dời → một bên thắng, đơn CHECKED_IN không bị dời", async () => {
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(plus(vn("2026-12-09", "18:00"), -10 * 60_000)); // đã mở check-in
      const d = await mkD123(w);
      const [move, checkIn] = await Promise.all([
        postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00"))),
        postCheckIn(w.NV.cookie, d.id),
      ]);
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
      if (row.status === BookingStatus.CHECKED_IN) {
        expect(checkIn.status).toBe(200);
        expect(move.status).toBe(409);
        expect(row.courtId).toBe(w.A1.id);
      } else {
        expect(move.status).toBe(200);
        expect(row.courtId).toBe(w.A2.id);
        expect(checkIn.status).toBeGreaterThanOrEqual(409); // chưa tới giờ check-in ở chỗ mới
      }
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-093..TC-095: hoàn tác đồng thời", () => {
  it(`TC-093: ×${ROUNDS} hoàn tác ∥ đặt sân vào khung cũ → đúng 1 thành công`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const d = await mkD123(w);
      const moved = await postMove(
        w.QL.cookie,
        d.id,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      );
      expect(moved.status).toBe(200);
      const customer = await createCustomer({ name: `Khách ${i}` });
      const undo = () => postUndo(w.QL.cookie, d.id, { moveId: moved.body.data.move.id });
      const book = () =>
        postBookingBody(
          customer.cookie,
          bookingBody(w.A1.id, "2026-12-09", "18:00", 90, { expectedPrice: "300000" }),
        );
      const res = await (i % 2 === 0
        ? Promise.all([undo(), book()])
        : Promise.all([book(), undo()]));
      expect(res.filter((x) => x.status === 200 || x.status === 201)).toHaveLength(1);
      const lost = res.filter((x) => x.status === 409);
      expect(lost).toHaveLength(1);
      expect(codeOf(lost[0]!)).toBe("BOOKING_CONFLICT");
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-094: hai hoàn tác cùng moveId → 1 thành công, 1 UNDO_NOT_AVAILABLE, 1 dòng UNDO", async () => {
    for (let i = 0; i < 5; i++) {
      const d = await mkD123(w);
      const moved = await postMove(
        w.QL.cookie,
        d.id,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      );
      const body = { moveId: moved.body.data.move.id };
      const res = await Promise.all([
        postUndo(w.QL.cookie, d.id, body),
        postUndo(w.QL.cookie, d.id, body),
      ]);
      expect(statuses(res)).toEqual([200, 422]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["UNDO_NOT_AVAILABLE"]);
      expect(await prisma.bookingMove.count({ where: { bookingId: d.id, kind: "UNDO" } })).toBe(1);
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-095: hoàn tác ∥ dời tiếp cùng đơn → nhất quán theo thứ tự khoá, không nửa vời", async () => {
    for (let i = 0; i < 10; i++) {
      const d = await mkD123(w);
      const first = await postMove(
        w.QL.cookie,
        d.id,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      );
      const now1 = {
        courtId: w.A2.id,
        startAt: vn("2026-12-10", "18:00"),
        status: BookingStatus.CONFIRMED,
      };
      const [undo, move2] = await Promise.all([
        postUndo(w.QL.cookie, d.id, { moveId: first.body.data.move.id }),
        postMove(w.QL.cookie, d.id, moveBody(now1, to(w.A5.id, "2026-12-11", "18:00"))),
      ]);
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
      expect([undo.status, move2.status].filter((s) => s === 200)).toHaveLength(1);
      if (undo.status === 200) {
        expect(codeOf(move2)).toBe("BOOKING_CHANGED");
        expect(row.courtId).toBe(w.A1.id);
      } else {
        expect(codeOf(undo)).toBe("UNDO_NOT_AVAILABLE");
        expect(row.courtId).toBe(w.A5.id);
      }
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-096: dời ∥ đặt chuỗi định kỳ có một buổi trùng khung", () => {
  it("không chồng giờ; chuỗi thua → 409 và không tạo buổi nào (tất cả hoặc không)", async () => {
    for (let i = 0; i < 5; i++) {
      const d = await mkD123(w);
      const customer = await createCustomer({ name: `Khách chuỗi ${i}` });
      // chuỗi 2 tuần: Thứ Năm 10/12 và 17/12, 18:00 – 19:30, Sân 2
      const series = seriesBody(w.A2.id, "2026-12-10", "18:00", 90, 2);
      const [move, rec] = await Promise.all([
        postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00"))),
        postRecurring(customer.cookie, series),
      ]);
      const sessions = await prisma.booking.count({
        where: { courtId: w.A2.id, userId: customer.user.id },
      });
      if (move.status === 200) {
        expect(rec.status).toBe(409);
        expect(sessions).toBe(0);
      } else {
        expect(codeOf(move)).toBe("BOOKING_CONFLICT");
        expect(rec.status).toBe(201);
        expect(sessions).toBe(2);
      }
      await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
      await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-097: dời ∥ ghi bảng giá / ngừng sân đích / ngừng khách", () => {
  it("không deadlock, không treo, kết quả hợp lệ", async () => {
    // Đổi giá Thứ Năm của Sân 2 song song: dời thành công với giá đúng lúc khoá, hoặc PRICE_CHANGED
    const d = await mkD123(w);
    const [move, price] = await Promise.all([
      postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00"))),
      putDay(w.QL2.cookie, w.A2.id, 4, [r("06:00", "22:00", 300_000)]),
    ]);
    expect(price.status).toBe(200);
    expect([200, 409]).toContain(move.status);
    if (move.status === 409) expect(codeOf(move)).toBe("PRICE_CHANGED");

    // Ngừng sân đích song song
    const d2 = await mkD123(w, { startAt: vn("2026-12-09", "09:00") });
    const [move2, stop] = await Promise.all([
      postMove(w.QL.cookie, d2.id, moveBody(d2, to(w.A5.id, "2026-12-11", "09:00"))),
      request(app)
        .patch(`/api/admin/courts/${w.A5.id}/status`)
        .set("Cookie", w.QL2.cookie)
        .send({ isActive: false }),
    ]);
    expect(stop.status).toBe(200);
    expect([200, 422]).toContain(move2.status);
    if (move2.status === 422) expect(codeOf(move2)).toBe("COURT_UNAVAILABLE");
    await request(app)
      .patch(`/api/admin/courts/${w.A5.id}/status`)
      .set("Cookie", w.QL2.cookie)
      .send({ isActive: true });

    // Ngừng tài khoản khách (kèm huỷ đơn sắp tới) song song với dời đơn của khách đó
    const kc = await createCustomer({ name: "Khách bị ngừng" });
    const d3 = await mkB({
      userId: kc.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-13", "18:00"),
      price: 300_000,
    });
    const [move3, off] = await Promise.all([
      postMove(w.QL.cookie, d3.id, moveBody(d3, to(w.A2.id, "2026-12-13", "18:00"), "300000")),
      CS(w.QL2.cookie, kc.user.id, deactivateBody()),
    ]);
    expect(off.status).toBe(200);
    expect([200, 409]).toContain(move3.status); // dời trước (rồi bị huỷ) hoặc BOOKING_CHANGED
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d3.id } })).status).toBe(
      BookingStatus.CANCELLED,
    );
  });
});

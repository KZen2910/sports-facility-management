import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { postCancel } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { bookingBody, createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { hold } from "../../../test/lockFixtures";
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
  vn,
} from "../../../test/moveFixtures";
import { CS, deactivateBody } from "../../../test/peopleFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import {
  codeOf,
  eventKinds,
  postMeUndoCancel,
  postUndoCancel,
  postUndoCheckIn,
} from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power PR-1, đồng thời (BR-13, ADR-0001, ADR-0022): TC-022, TC-054..TC-067. Mỗi vòng dùng đơn mới;
// Promise.all các request thật; sau mỗi vòng kiểm không đơn nào chồng giờ và withDeadlockRetry 0 lần.
// TC-057 là TEST BẮT BUỘC: hoàn tác huỷ ‖ đặt mới cùng khung, ×20 → đúng 1 thành công.

const ROUNDS = 20;
let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const REASON = "Sân 1 hỏng lưới";
const MIN = 60_000;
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
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
  await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const rowOf = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id } });
const adminCancel = async (id: number): Promise<number> => {
  const res = await postCancel(w.QL.cookie, id, { reason: REASON });
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};
const holding = (courtId: number, startAt: Date) =>
  prisma.booking.count({ where: { courtId, startAt, status: { not: BookingStatus.CANCELLED } } });
// Đơn #123 của KA ở A1, 09/12 18:00 – 19:30, đã được Quản lý huỷ (còn 30 giây để hoàn tác)
const cancelled123 = async () => {
  const d = await mkD123(w);
  return { d, eventId: await adminCancel(d.id) };
};
const book = (cookie: string, courtId = w.A1.id, date = "2026-12-09", start = "18:00") =>
  postBookingBody(cookie, bookingBody(courtId, date, start, 90));

describe("TC-022: hai huỷ song song cùng đơn", () => {
  it("1 × 200, 1 × 409 BOOKING_ALREADY_CANCELLED; đúng 1 dòng CANCEL; 0 deadlock", async () => {
    for (let i = 0; i < 5; i++) {
      const d = await mkD123(w);
      const res = await Promise.all([
        postCancel(w.QL.cookie, d.id, { reason: REASON }),
        postCancel(w.QL2.cookie, d.id, { reason: REASON }),
      ]);
      expect(statuses(res)).toEqual([200, 409]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["BOOKING_ALREADY_CANCELLED"]);
      expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
      await deleteBookings({ where: { id: d.id } });
    }
  });
});

describe("TC-057, TC-058: hoàn tác huỷ ‖ đặt mới cùng khung (BẮT BUỘC)", () => {
  it(`TC-057: ×${ROUNDS} – đúng 1 thành công, DB đúng 1 đơn giữ chỗ trong khung`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const { d, eventId } = await cancelled123();
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        book(w.KB.cookie),
      ]);
      const [undo, booking] = res as [request.Response, request.Response];
      if (undo.status === 200) {
        expect(booking.status).toBe(409);
        expect(codeOf(booking)).toBe("BOOKING_CONFLICT");
      } else {
        expect(undo.status).toBe(409);
        expect(codeOf(undo)).toBe("BOOKING_CONFLICT");
        expect(booking.status).toBe(201);
      }
      expect(await holding(w.A1.id, vn("2026-12-09", "18:00"))).toBe(1);
      await expectNoOverlap(courtIds());
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-058: khách tự hoàn tác ‖ khách khác đặt cùng khung → đúng 1 thành công", async () => {
    for (let i = 0; i < 10; i++) {
      const d = await mkD123(w);
      const cancel = await cancelMine(w.KA.cookie, d.id);
      expect(cancel.status).toBe(200);
      const eventId = cancel.body.data.undo.eventId as number;
      const res = await Promise.all([
        postMeUndoCancel(w.KA.cookie, d.id, { eventId }),
        book(w.KB.cookie),
      ]);
      expect(res.filter((r) => r.status < 300)).toHaveLength(1);
      expect(res.filter((r) => r.status === 409).map(codeOf)).toEqual(["BOOKING_CONFLICT"]);
      expect(await holding(w.A1.id, vn("2026-12-09", "18:00"))).toBe(1);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-059, TC-060: hai hoàn tác song song", () => {
  it("TC-059: hai đơn CHỒNG GIỜ đều đang CANCELLED → tối đa 1 thành công, bên kia 409", async () => {
    for (let i = 0; i < 10; i++) {
      const a = await mkD123(w);
      const b = await mkB({
        userId: w.KB.user.id,
        courtId: w.A1.id,
        startAt: vn("2026-12-09", "18:30"),
        price: 300_000,
      });
      const ea = await adminCancel(a.id);
      const eb = await adminCancel(b.id);
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, a.id, { eventId: ea }),
        postUndoCancel(w.QL.cookie, b.id, { eventId: eb }),
      ]);
      expect(statuses(res)).toEqual([200, 409]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["BOOKING_CONFLICT"]);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-060: hai hoàn tác cùng đơn, cùng eventId → 1 × 200, 1 × 422; đúng 1 dòng UNCANCEL", async () => {
    for (let i = 0; i < 10; i++) {
      const { d, eventId } = await cancelled123();
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
      ]);
      expect(statuses(res)).toEqual([200, 422]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["UNDO_NOT_AVAILABLE"]);
      expect((await eventKinds(d.id)).filter((k) => k === "UNCANCEL")).toHaveLength(1);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-061, TC-062: hoàn tác ‖ dời đơn / đặt chuỗi vào khung", () => {
  it("TC-061: hoàn tác #123 ‖ dời đơn khác vào đúng khung → đúng 1 thành công", async () => {
    for (let i = 0; i < 10; i++) {
      const { d, eventId } = await cancelled123();
      const other = await mkB({
        userId: w.KB.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-12-09", "18:00"),
        price: 300_000,
      });
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        postMove(
          w.QL2.cookie,
          other.id,
          moveBody(other, { courtId: w.A1.id, date: "2026-12-09", time: "18:00" }),
        ),
      ]);
      expect(res.filter((r) => r.status === 200)).toHaveLength(1);
      expect(res.filter((r) => r.status === 409).map(codeOf)).toEqual(["BOOKING_CONFLICT"]);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-062: hoàn tác ‖ đặt chuỗi 4 tuần có 1 buổi trùng → không bao giờ cả hai thành công", async () => {
    for (let i = 0; i < 10; i++) {
      const { d, eventId } = await cancelled123();
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        // Thứ Tư 09/12 18:00 là buổi đầu của chuỗi, trùng khung của #123
        postRecurring(w.KB.cookie, seriesBody(w.A1.id, "2026-12-09", "18:00", 90, 4)),
      ]);
      const [undo, series] = res as [request.Response, request.Response];
      if (undo.status === 200) {
        expect(series.status).toBe(409);
        expect(codeOf(series)).toBe("BOOKING_CONFLICT");
        expect(series.body.error.details?.conflictDates).toContain("2026-12-09");
        expect(await prisma.recurringBooking.count({ where: { userId: w.KB.user.id } })).toBe(0);
      } else {
        expect(undo.status).toBe(409);
        expect(series.status).toBe(201);
      }
      expect(await holding(w.A1.id, vn("2026-12-09", "18:00"))).toBe(1);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
      await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
    }
  });
});

describe("TC-063, TC-064: khách và hạn mức / ngừng khách", () => {
  it("TC-063: khách có 9 đơn sắp tới + 1 vừa huỷ; hoàn tác ‖ đặt đơn thứ 10 ở sân khác → tổng ≤ 10, đúng 1 thành công", async () => {
    for (let i = 0; i < 10; i++) {
      const kc = await createCustomer({ name: `Khách hạn mức ${i}` });
      const d = await mkD123(w, { userId: kc.user.id });
      for (let k = 0; k < 9; k++) {
        await mkB({
          userId: kc.user.id,
          courtId: w.A3.id,
          startAt: vn("2026-12-12", `${String(6 + k).padStart(2, "0")}:00`),
          minutes: 60,
          price: 100_000,
        });
      }
      const cancel = await cancelMine(kc.cookie, d.id);
      expect(cancel.status).toBe(200);
      const eventId = cancel.body.data.undo.eventId as number;
      const res = await Promise.all([
        postMeUndoCancel(kc.cookie, d.id, { eventId }),
        postBookingBody(kc.cookie, bookingBody(w.A2.id, "2026-12-14", "18:00", 60)),
      ]);
      expect(res.filter((r) => r.status === 200 || r.status === 201)).toHaveLength(1);
      expect(res.filter((r) => r.status === 422).map(codeOf)).toEqual(["BOOKING_LIMIT_REACHED"]);
      const upcoming = await prisma.booking.count({
        where: {
          userId: kc.user.id,
          recurringId: null,
          status: { not: BookingStatus.CANCELLED },
          startAt: { gt: N0 },
        },
      });
      expect(upcoming).toBe(10);
      await deleteBookings({ where: { userId: kc.user.id } });
    }
  });

  it("TC-064: Quản lý hoàn tác ‖ Quản lý ngừng khách kèm huỷ → khách ngừng và không còn đơn giữ chỗ sắp tới", async () => {
    for (let i = 0; i < 5; i++) {
      const kc = await createCustomer({ name: `Khách ngừng ${i}` });
      const d = await mkD123(w, { userId: kc.user.id });
      const eventId = await adminCancel(d.id);
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        CS(w.QL2.cookie, kc.user.id, deactivateBody()),
      ]);
      expect(res[1].status).toBe(200);
      expect([200, 422]).toContain(res[0].status);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: kc.user.id } })).isActive).toBe(
        false,
      );
      expect(
        await prisma.booking.count({
          where: {
            userId: kc.user.id,
            status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
            startAt: { gt: N0 },
          },
        }),
      ).toBe(0);
      await deleteBookings({ where: { userId: kc.user.id } });
    }
  });
});

describe("TC-065, TC-066, TC-067: hoàn tác ‖ check-in, chờ khoá, không giữ trạng thái trong bộ nhớ", () => {
  it("TC-065: hoàn tác huỷ ‖ check-in cùng đơn → không deadlock, trạng thái cuối hợp lệ", async () => {
    for (let i = 0; i < 10; i++) {
      const d = await mkD123(w, { startAt: plus(N0, 10 * MIN), minutes: 60 });
      const eventId = await adminCancel(d.id);
      const res = await Promise.all([
        postUndoCancel(w.QL.cookie, d.id, { eventId }),
        postCheckIn(w.NV.cookie, d.id),
      ]);
      expect(res.every((r) => r.status < 500)).toBe(true);
      expect(res[0].status).toBe(200); // hoàn tác luôn thành công (check-in không chặn được)
      expect([200, 409]).toContain(res[1].status);
      const status = (await rowOf(d.id)).status;
      expect(status).toBe(res[1].status === 200 ? "CHECKED_IN" : "CONFIRMED");
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-066: giữ khoá sân lâu hơn thời gian chờ khoá → 503 SERVER_BUSY, không ghi gì", async () => {
    const { d, eventId } = await cancelled123();
    const lock = await hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`;
    });
    try {
      const res = await postUndoCancel(w.QL.cookie, d.id, { eventId });
      expect(res.status).toBe(503);
      expect(codeOf(res)).toBe("SERVER_BUSY");
    } finally {
      await lock.release();
    }
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
    expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
  }, 20_000);

  it("TC-067: reset module giữa huỷ và hoàn tác vẫn hoàn tác được (mọi điều kiện đọc từ DB)", async () => {
    const { d, eventId } = await cancelled123();
    vi.resetModules();
    const fresh = await vi.importActual<typeof import("../../app")>("../../app");
    const freshPrisma = (
      await vi.importActual<typeof import("../../lib/prisma")>("../../lib/prisma")
    ).prisma;
    try {
      const res = await request(fresh.app)
        .post(`/api/admin/bookings/${d.id}/cancel/undo`)
        .set("Cookie", w.QL.cookie)
        .send({ eventId });
      expect(res.status).toBe(200);
    } finally {
      if (freshPrisma !== prisma) await freshPrisma.$disconnect();
    }
    expect((await rowOf(d.id)).status).toBe("CONFIRMED");
  });
});

describe("TC-054..TC-056: check-in song song và không chờ khoá sân", () => {
  const soon = (over: Partial<Parameters<typeof mkB>[0]> = {}) =>
    mkD123(w, { startAt: plus(N0, 10 * MIN), minutes: 60, ...over });

  it("TC-054: hai check-in song song → 1 × 200, 1 × 409 BOOKING_ALREADY_CHECKED_IN; đúng 1 dòng CHECK_IN", async () => {
    for (let i = 0; i < 10; i++) {
      const d = await soon();
      const res = await Promise.all([
        postCheckIn(w.NV.cookie, d.id),
        postCheckIn(w.QL.cookie, d.id),
      ]);
      expect(statuses(res)).toEqual([200, 409]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["BOOKING_ALREADY_CHECKED_IN"]);
      expect(await eventKinds(d.id)).toEqual(["CHECK_IN"]);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-055: hai hoàn tác check-in song song cùng eventId → 1 × 200, 1 × 422; đúng 1 dòng UNDO_CHECK_IN", async () => {
    for (let i = 0; i < 10; i++) {
      const d = await soon();
      const checkIn = await postCheckIn(w.NV.cookie, d.id);
      const eventId = checkIn.body.data.undo.eventId as number;
      const res = await Promise.all([
        postUndoCheckIn(w.NV.cookie, d.id, { eventId }),
        postUndoCheckIn(w.NV.cookie, d.id, { eventId }),
      ]);
      expect(statuses(res)).toEqual([200, 422]);
      expect(res.map(codeOf).filter(Boolean)).toEqual(["UNDO_NOT_AVAILABLE"]);
      expect((await eventKinds(d.id)).filter((k) => k === "UNDO_CHECK_IN")).toHaveLength(1);
      await deleteBookings({ where: { courtId: { in: courtIds() } } });
    }
  });

  it("TC-056: giữ courts FOR UPDATE → hoàn tác check-in KHÔNG bị chờ (không khoá courts / users)", async () => {
    const d = await soon();
    const checkIn = await postCheckIn(w.NV.cookie, d.id);
    const eventId = checkIn.body.data.undo.eventId as number;
    const lock = await hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${w.KA.user.id} FOR UPDATE`;
    });
    try {
      const started = Date.now();
      const res = await postUndoCheckIn(w.NV.cookie, d.id, { eventId });
      expect(res.status).toBe(200);
      expect(Date.now() - started).toBeLessThan(2_500);
    } finally {
      await lock.release();
    }
  }, 20_000);
});

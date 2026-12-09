import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { deleteBookings } from "../../../test/bookingCleanup";
import { createCustomer } from "../../../test/bookingFixtures";
import {
  type MoveWorld,
  N0,
  expectNoOverlap,
  mkB,
  mkD123,
  moveWorld,
  plus,
} from "../../../test/moveFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { codeOf, eventKinds, eventsOf, postUndoCheckIn } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power PR-1, check-in và hoàn tác check-in: TC-041..TC-053. N0 = Thứ Hai 07/12/2026 10:00 giờ VN.
// Đơn của KA ở Sân 1 cụm A (NV được gán), bắt đầu sau 10 phút (trong cửa sổ check-in 30 phút).

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const MIN = 60_000;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  await prisma.staffVenue.deleteMany({ where: { userId: w.NV.user.id, venueId: { not: w.A.id } } });
  await prisma.staffVenue.upsert({
    where: { userId_venueId: { userId: w.NV.user.id, venueId: w.A.id } },
    create: { userId: w.NV.user.id, venueId: w.A.id },
    update: {},
  });
  await expectNoOverlap(courtIds());
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const soon = (over: Partial<Parameters<typeof mkB>[0]> = {}) =>
  mkD123(w, { startAt: plus(N0, 10 * MIN), minutes: 60, ...over });
const rowOf = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id } });
const checkInOk = async (id: number, cookie = w.NV.cookie): Promise<number> => {
  const res = await postCheckIn(cookie, id);
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};
const undo = (id: number, eventId: number, cookie = w.NV.cookie) =>
  postUndoCheckIn(cookie, id, { eventId });

describe("TC-041, TC-042: check-in ghi lịch sử", () => {
  it("TC-041: 200 + undo + meta.serverTime; dòng CHECK_IN CONFIRMED → CHECKED_IN, vai trò STAFF", async () => {
    const d = await soon();
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: d.id, checkIn: expect.anything() });
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
    const [e] = await eventsOf(d.id);
    expect(res.body.data.undo).toEqual({
      eventId: e!.id,
      undoUntil: new Date(e!.createdAt.getTime() + 15_000).toISOString(),
    });
    expect(e).toMatchObject({
      kind: "CHECK_IN",
      fromStatus: "CONFIRMED",
      toStatus: "CHECKED_IN",
      actorId: w.NV.user.id,
      actorRole: "STAFF",
    });
    expect((await rowOf(d.id)).checkedInAt).toEqual(e!.createdAt);
  });

  it("TC-042: lỗi check-in → mã đúng, không có dòng lịch sử", async () => {
    const done = await soon();
    await checkInOk(done.id);
    const again = await postCheckIn(w.NV.cookie, done.id);
    expect(again.status).toBe(409);
    expect(codeOf(again)).toBe("BOOKING_ALREADY_CHECKED_IN");
    expect(await eventsOf(done.id)).toHaveLength(1);

    const cancelled = await soon({ courtId: w.A2.id, status: "CANCELLED" });
    const c = await postCheckIn(w.NV.cookie, cancelled.id);
    expect(c.status).toBe(409);
    expect(codeOf(c)).toBe("BOOKING_ALREADY_CANCELLED");

    const early = await soon({ courtId: w.A3.id, startAt: plus(N0, 31 * MIN) });
    const e = await postCheckIn(w.NV.cookie, early.id);
    expect(e.status).toBe(422);
    expect(codeOf(e)).toBe("CHECK_IN_TOO_EARLY");

    const late = await soon({ courtId: w.A5.id, startAt: plus(N0, -120 * MIN), minutes: 60 });
    const l = await postCheckIn(w.NV.cookie, late.id);
    expect(l.status).toBe(422);
    expect(codeOf(l)).toBe("CHECK_IN_TOO_LATE");

    expect((await postCheckIn(w.NV.cookie, 2_147_483_000)).status).toBe(404);
    for (const id of [cancelled.id, early.id, late.id]) expect(await eventsOf(id)).toHaveLength(0);
  });
});

describe("TC-043..TC-045: hoàn tác check-in", () => {
  it("TC-043: về CONFIRMED, checked_in_* NULL, dòng UNDO_CHECK_IN, response không có undo", async () => {
    const d = await soon();
    const eventId = await checkInOk(d.id);
    vi.setSystemTime(plus(N0, 5_000));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data.undo).toBeUndefined();
    expect(res.body.data.id).toBe(d.id);
    expect(await rowOf(d.id)).toMatchObject({
      status: "CONFIRMED",
      checkedInAt: null,
      checkedInById: null,
    });
    const events = await eventsOf(d.id);
    expect(events.map((e) => e.kind)).toEqual(["CHECK_IN", "UNDO_CHECK_IN"]);
    expect(events[1]).toMatchObject({ fromStatus: "CHECKED_IN", toStatus: "CONFIRMED" });
  });

  it("TC-044: check-in lại được, sinh dòng CHECK_IN mới; hoàn tác lại bằng eventId mới", async () => {
    const d = await soon();
    const first = await checkInOk(d.id);
    expect((await undo(d.id, first)).status).toBe(200);
    vi.setSystemTime(plus(N0, 1_000));
    const second = await checkInOk(d.id);
    expect(second).not.toBe(first);
    expect((await undo(d.id, first)).status).toBe(422);
    expect((await undo(d.id, second)).status).toBe(200);
    expect(await eventKinds(d.id)).toEqual([
      "CHECK_IN",
      "UNDO_CHECK_IN",
      "CHECK_IN",
      "UNDO_CHECK_IN",
    ]);
  });

  it("TC-045: check-in sát giờ kết thúc, hoàn tác sau khi đã quá CHECK_IN_TOO_LATE (trong 30 s) → 200", async () => {
    const d = await soon({ startAt: plus(N0, -30 * MIN), minutes: 30 }); // kết thúc đúng N0
    vi.setSystemTime(plus(N0, -1_000));
    const eventId = await checkInOk(d.id);
    vi.setSystemTime(plus(N0, 5_000)); // đã qua giờ kết thúc
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(200);
    expect((await rowOf(d.id)).status).toBe("CONFIRMED");
  });
});

describe("TC-046..TC-048: không còn hoàn tác được", () => {
  it("TC-046: nhân viên khác cùng cụm / Admin khác hoàn tác → 422", async () => {
    const d = await soon();
    const eventId = await checkInOk(d.id);
    const other = await createCustomer({ role: "STAFF" });
    await prisma.staffVenue.create({ data: { userId: other.user.id, venueId: w.A.id } });
    try {
      for (const cookie of [other.cookie, w.QL.cookie]) {
        const res = await undo(d.id, eventId, cookie);
        expect(res.status).toBe(422);
        expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
      }
      expect((await rowOf(d.id)).status).toBe("CHECKED_IN");
    } finally {
      await prisma.staffVenue.deleteMany({ where: { userId: other.user.id } });
    }
  });

  it.each([
    [30_000, 200],
    [30_001, 422],
  ])("TC-047: hoàn tác sau %d ms → %d", async (ms, status) => {
    const d = await soon();
    const eventId = await checkInOk(d.id);
    vi.setSystemTime(plus(N0, ms));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(status);
    if (status === 422) expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });

  it("TC-048: đơn không còn CHECKED_IN, hoặc checked_in_at lệch sự kiện → 422", async () => {
    const a = await soon();
    const ea = await checkInOk(a.id);
    await prisma.booking.update({ where: { id: a.id }, data: { status: "CONFIRMED" } });
    expect((await undo(a.id, ea)).status).toBe(422);

    const b = await soon({ courtId: w.A2.id });
    const eb = await checkInOk(b.id);
    await prisma.booking.update({ where: { id: b.id }, data: { checkedInAt: plus(N0, 1) } });
    const res = await undo(b.id, eb);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });
});

describe("TC-049..TC-053: phạm vi cụm, vai trò, demo, validate", () => {
  it("TC-049: check-in xong thì Admin gỡ cụm khỏi nhân viên → hoàn tác 404, đơn giữ CHECKED_IN", async () => {
    const d = await soon();
    const eventId = await checkInOk(d.id);
    await prisma.staffVenue.deleteMany({ where: { userId: w.NV.user.id } });
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(404);
    expect(codeOf(res)).toBe("NOT_FOUND");
    expect((await rowOf(d.id)).status).toBe("CHECKED_IN");
  });

  it("TC-050: đơn ở cụm B chưa bao giờ được gán → 404", async () => {
    const d = await soon({ courtId: w.B1.id });
    const e = await prisma.bookingStatusEvent.create({
      data: {
        bookingId: d.id,
        kind: "CHECK_IN",
        actorId: w.NV.user.id,
        actorRole: "STAFF",
        fromStatus: "CONFIRMED",
        toStatus: "CHECKED_IN",
        createdAt: N0,
      },
    });
    await prisma.booking.update({
      where: { id: d.id },
      data: { status: "CHECKED_IN", checkedInAt: N0, checkedInById: w.NV.user.id },
    });
    const res = await undo(d.id, e.id);
    expect(res.status).toBe(404);
    expect((await rowOf(d.id)).status).toBe("CHECKED_IN");
  });

  it("TC-051: Admin check-in rồi hoàn tác đơn ở cụm bất kỳ → 200", async () => {
    const d = await soon({ courtId: w.B1.id });
    const eventId = await checkInOk(d.id, w.QL.cookie);
    expect((await eventsOf(d.id))[0]?.actorRole).toBe("ADMIN");
    expect((await undo(d.id, eventId, w.QL.cookie)).status).toBe(200);
    expect((await rowOf(d.id)).status).toBe("CONFIRMED");
  });

  it("TC-053: body sai 400; eventId của sự kiện CANCEL 404; khách 403; chưa đăng nhập 401", async () => {
    const d = await soon();
    const eventId = await checkInOk(d.id);
    for (const body of [{}, { eventId: -1 }, { eventId: "abc" }, { eventId: 1.5 }]) {
      const res = await postUndoCheckIn(w.NV.cookie, d.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(codeOf(res)).toBe("BAD_REQUEST");
    }
    expect((await postUndoCheckIn(w.NV.cookie, "abc", { eventId })).status).toBe(400);
    const cancelEvent = await prisma.bookingStatusEvent.create({
      data: {
        bookingId: d.id,
        kind: "CANCEL",
        actorId: w.QL.user.id,
        actorRole: "ADMIN",
        fromStatus: "CONFIRMED",
        toStatus: "CANCELLED",
        createdAt: N0,
      },
    });
    expect((await undo(d.id, cancelEvent.id)).status).toBe(404);
    const res = await undo(d.id, eventId, w.KA.cookie);
    expect(res.status).toBe(403);
    expect(codeOf(res)).toBe("FORBIDDEN");
    expect((await postUndoCheckIn(undefined, d.id, { eventId })).status).toBe(401);
  });
});

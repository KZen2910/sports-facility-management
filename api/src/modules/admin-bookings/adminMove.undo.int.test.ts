import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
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
  snapshotOf,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd POST /api/admin/bookings/:id/move/undo: TC-059..TC-070.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];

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
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

type Booked = Awaited<ReturnType<typeof mkD123>>;
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
const codeOf = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

// QL dời #d sang Sân 2 ngày 10/12 (giá 300.000) lúc `now` hiện tại; trả moveId
const doMove = async (d: Booked, cookie = w.QL.cookie, courtId = w.A2.id): Promise<number> => {
  const res = await postMove(cookie, d.id, moveBody(d, to(courtId, "2026-12-10", "18:00")));
  expect(res.status).toBe(200);
  return res.body.data.move.id as number;
};

describe("TC-059, TC-060: hoàn tác thành công, trả đúng giá cũ", () => {
  it("TC-059: về Sân 1, 09/12 18:00 – 19:30, giá 300000; dòng UNDO; response không có move", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    vi.setSystemTime(plus(N0, 5000));
    const res = await postUndo(w.QL.cookie, d.id, { moveId });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data.move).toBeUndefined();
    expect(res.body.data.booking).toMatchObject({
      court: { id: w.A1.id },
      startAt: "2026-12-09T11:00:00.000Z",
      endAt: "2026-12-09T12:30:00.000Z",
      totalPrice: "300000",
    });
    expect(res.body.data.booking.moves.map((m: { kind: string }) => m.kind)).toEqual([
      "MOVE",
      "UNDO",
    ]);
    const undo = await prisma.bookingMove.findFirstOrThrow({
      where: { bookingId: d.id, kind: "UNDO" },
    });
    expect(undo).toMatchObject({ fromCourtId: w.A2.id, toCourtId: w.A1.id, actorId: w.QL.user.id });
    expect(undo.toStartAt).toEqual(d.startAt);
    expect(undo.toPrice.toString()).toBe("300000");
  });

  it("TC-060: giá về đúng giá cũ dù bảng giá đã đổi (không tính lại)", async () => {
    const d = await mkD123(w);
    const move = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-12", "18:00"), "360000"),
    );
    expect(move.status).toBe(200);
    await prisma.priceRule.updateMany({
      where: { courtId: w.A1.id },
      data: { pricePerHour: 400_000 },
    });
    try {
      const res = await postUndo(w.QL.cookie, d.id, { moveId: move.body.data.move.id });
      expect(res.status).toBe(200);
      expect(res.body.data.booking.totalPrice).toBe("300000");
      expect(
        (await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).totalPrice.toString(),
      ).toBe("300000");
    } finally {
      await prisma.priceRule.updateMany({
        where: { courtId: w.A1.id, dayOfWeek: { in: [1, 2, 3, 4, 5] } },
        data: { pricePerHour: 200_000 },
      });
      await prisma.priceRule.updateMany({
        where: { courtId: w.A1.id, dayOfWeek: { in: [0, 6] } },
        data: { pricePerHour: 240_000 },
      });
    }
  });
});

describe("TC-061: ngưỡng máy chủ 30 giây", () => {
  it.each([
    [15_000, 200],
    [29_900, 200],
    [30_000, 200],
    [30_001, 422],
  ])("hoàn tác sau %d ms → %d", async (ms, status) => {
    const d = await mkD123(w, { startAt: vn("2026-12-09", "18:00") });
    const moveId = await doMove(d);
    vi.setSystemTime(plus(N0, ms));
    const res = await postUndo(w.QL.cookie, d.id, { moveId });
    expect(res.status).toBe(status);
    if (status === 422) expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });
});

describe("TC-062..TC-066: không còn hoàn tác được", () => {
  it("TC-062: Quản lý khác hoàn tác → 422, đơn giữ chỗ mới", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    const res = await postUndo(w.QL2.cookie, d.id, { moveId });
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: "UNDO_NOT_AVAILABLE",
      message: "Không thể hoàn tác thao tác này nữa",
    });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).courtId).toBe(w.A2.id);
  });

  it("TC-063: chỉ lần dời gần nhất", async () => {
    const d = await mkD123(w);
    const first = await doMove(d);
    const second = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { ...d, courtId: w.A2.id, startAt: vn("2026-12-10", "18:00") },
        to(w.A2.id, "2026-12-11", "18:00"),
      ),
    );
    expect(second.status).toBe(200);
    expect(codeOf(await postUndo(w.QL.cookie, d.id, { moveId: first }))).toBe("UNDO_NOT_AVAILABLE");
    expect((await postUndo(w.QL.cookie, d.id, { moveId: second.body.data.move.id })).status).toBe(
      200,
    );
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.startAt).toEqual(vn("2026-12-10", "18:00")); // về chỗ sau lần dời #1
  });

  it("TC-064: hoàn tác lần nữa cùng moveId → 422; hoàn tác id của dòng UNDO → 404", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    expect((await postUndo(w.QL.cookie, d.id, { moveId })).status).toBe(200);
    const again = await postUndo(w.QL.cookie, d.id, { moveId });
    expect(again.status).toBe(422);
    const undoRow = await prisma.bookingMove.findFirstOrThrow({
      where: { bookingId: d.id, kind: "UNDO" },
    });
    const onUndo = await postUndo(w.QL.cookie, d.id, { moveId: undoRow.id });
    expect(onUndo.status).toBe(404);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).courtId).toBe(w.A1.id);
    expect(await prisma.bookingMove.count({ where: { bookingId: d.id, kind: "UNDO" } })).toBe(1);
  });

  it("TC-065: khách huỷ / nhân viên check-in sau khi dời → 422, trạng thái không bị ghi đè", async () => {
    for (const status of [BookingStatus.CANCELLED, BookingStatus.CHECKED_IN]) {
      const d = await mkD123(w);
      const moveId = await doMove(d);
      await prisma.booking.update({ where: { id: d.id }, data: { status } });
      const res = await postUndo(w.QL.cookie, d.id, { moveId });
      expect(res.status).toBe(422);
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
      expect(row.status).toBe(status);
      expect(row.courtId).toBe(w.A2.id);
      await deleteBookings({ where: { id: d.id } });
    }
  });

  it("TC-066: giờ cũ đã qua (vẫn trong 30 giây) hoặc đơn bị sửa khác to_* → 422", async () => {
    vi.setSystemTime(plus(vn("2026-12-09", "18:00"), -10_000)); // 17:59:50
    const d = await mkD123(w);
    const moveId = await doMove(d);
    vi.setSystemTime(plus(vn("2026-12-09", "18:00"), 10_000));
    expect(codeOf(await postUndo(w.QL.cookie, d.id, { moveId }))).toBe("UNDO_NOT_AVAILABLE");

    vi.setSystemTime(N0);
    await deleteBookings({ where: { id: d.id } });
    const d2 = await mkD123(w, { startAt: vn("2026-12-09", "09:00"), price: 300_000 });
    const m2 = await doMove(d2);
    await prisma.booking.update({ where: { id: d2.id }, data: { totalPrice: 123_000 } });
    expect(codeOf(await postUndo(w.QL.cookie, d2.id, { moveId: m2 }))).toBe("UNDO_NOT_AVAILABLE");
  });
});

describe("TC-067, TC-068: khung cũ bị chiếm, kiểm lại sân", () => {
  it("TC-067: khách khác đặt đúng khung cũ → 409 BOOKING_CONFLICT; đơn giữ vị trí mới; không dòng UNDO", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    const other = await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-09", "18:00"),
    });
    const before = await snapshotOf(d.id);
    const otherBefore = await snapshotOf(other.id);
    const res = await postUndo(w.QL.cookie, d.id, { moveId });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: "BOOKING_CONFLICT",
      message: "Không hoàn tác được: khung giờ cũ vừa có người đặt",
    });
    expect(await snapshotOf(d.id)).toEqual(before);
    expect(await snapshotOf(other.id)).toEqual(otherBefore);
    expect(await prisma.bookingMove.count({ where: { bookingId: d.id, kind: "UNDO" } })).toBe(0);
    await expectNoOverlap(courtIds());
  });

  it("TC-068: sân cũ ngừng / đổi giờ mở cửa sau khi dời → hoàn tác vẫn 200 (TL-3)", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    await prisma.court.update({ where: { id: w.A1.id }, data: { isActive: false } });
    await prisma.venue.update({
      where: { id: w.A.id },
      data: { openTime: "07:00", closeTime: "18:30" },
    });
    try {
      const res = await postUndo(w.QL.cookie, d.id, { moveId });
      expect(res.status).toBe(200);
      expect(res.body.data.booking.court.id).toBe(w.A1.id);
    } finally {
      await prisma.court.update({ where: { id: w.A1.id }, data: { isActive: true } });
      await prisma.venue.update({
        where: { id: w.A.id },
        data: { openTime: "06:00", closeTime: "22:00" },
      });
    }
  });
});

describe("TC-069, TC-070: moveId sai, dữ liệu sai", () => {
  it("TC-069: moveId của đơn khác / không tồn tại → 404 NOT_FOUND", async () => {
    const d = await mkD123(w);
    const other = await mkD123(w, { startAt: vn("2026-12-11", "18:00") });
    const otherMove = await doMove(other, w.QL.cookie, w.A5.id);
    const mine = await doMove(d);
    expect(mine).not.toBe(otherMove);
    for (const moveId of [otherMove, 2_000_000_000]) {
      const res = await postUndo(w.QL.cookie, d.id, { moveId });
      expect(res.status).toBe(404);
      expect(codeOf(res)).toBe("NOT_FOUND");
    }
  });

  it.each([{}, { moveId: -1 }, { moveId: "x" }])("TC-070: body %o → 400", async (body) => {
    const d = await mkD123(w);
    const res = await postUndo(w.QL.cookie, d.id, body);
    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe("BAD_REQUEST");
  });

  it("TC-070: trường lạ bị bỏ — đích lấy từ booking_moves", async () => {
    const d = await mkD123(w);
    const moveId = await doMove(d);
    const res = await postUndo(w.QL.cookie, d.id, {
      moveId,
      courtId: w.A5.id,
      startAt: vn("2026-12-20", "10:00").toISOString(),
    });
    expect(res.status).toBe(200);
    expect(res.body.data.booking.court.id).toBe(w.A1.id);
  });
});

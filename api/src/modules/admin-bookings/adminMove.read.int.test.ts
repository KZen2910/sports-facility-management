import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getCalendar, getDetail, mkSeries } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  mkD123,
  moveBody,
  moveWorld,
  plus,
  postMove,
  postUndo,
  vn,
} from "../../../test/moveFixtures";
import { getSchedule } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd API đọc được sửa: TC-120..TC-122, TC-126 (chi tiết, lịch tuần).

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });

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
  vi.restoreAllMocks();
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

type Block = { id: number; canMove: boolean; moved: boolean; recurring: { index: number } | null };
const blocksOf = (body: { data: { courts: Array<{ bookings: Block[] }> } }) =>
  body.data.courts.flatMap((c) => c.bookings);
const week = () => ({ venueId: w.A.id, week: "2026-12-07" });

describe("TC-120: chi tiết có lịch sử dời", () => {
  it("dời rồi hoàn tác: moves theo thứ tự thời gian, tên Quản lý, tên sân, from / to; chưa dời → []", async () => {
    const untouched = await mkD123(w, { startAt: vn("2026-12-11", "10:00") });
    expect((await getDetail(w.QL.cookie, untouched.id)).body.data.moves).toEqual([]);

    const d = await mkD123(w);
    const moved = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-12", "18:00"), "360000"),
    );
    vi.setSystemTime(plus(N0, 5_000));
    await postUndo(w.QL.cookie, d.id, { moveId: moved.body.data.move.id });
    const res = await getDetail(w.QL.cookie, d.id);
    const moves = res.body.data.moves as Array<Record<string, unknown>>;
    expect(moves.map((m) => m["kind"])).toEqual(["MOVE", "UNDO"]);
    expect(moves[0]).toMatchObject({
      at: N0.toISOString(),
      actor: { name: "Nguyễn Văn Quản" },
      from: {
        courtName: "Sân 1",
        startAt: "2026-12-09T11:00:00.000Z",
        endAt: "2026-12-09T12:30:00.000Z",
        totalPrice: "300000",
      },
      to: {
        courtName: "Sân 2",
        startAt: "2026-12-12T11:00:00.000Z",
        endAt: "2026-12-12T12:30:00.000Z",
        totalPrice: "360000",
      },
    });
    expect(moves[1]).toMatchObject({
      from: { courtName: "Sân 2" },
      to: { courtName: "Sân 1", totalPrice: "300000" },
    });
    // không lộ id người
    expect(JSON.stringify(moves)).not.toMatch(/actorId|actor_id/);
  });
});

describe("TC-121: movable", () => {
  it("CHECKED_IN, đã bắt đầu, CANCELLED → false; CONFIRMED tương lai → true", async () => {
    const cases: Array<[BookingStatus, string, boolean]> = [
      [BookingStatus.CHECKED_IN, "2026-12-09", false],
      [BookingStatus.CONFIRMED, "2026-12-07", false], // 07/12 08:00 đã bắt đầu (now 10:00)
      [BookingStatus.CANCELLED, "2026-12-09", false],
      [BookingStatus.CONFIRMED, "2026-12-09", true],
      [BookingStatus.PENDING, "2026-12-09", true],
    ];
    for (const [status, date, expected] of cases) {
      const time = date === "2026-12-07" ? "08:00" : "18:00";
      const d = await mkD123(w, { status, startAt: vn(date, time) });
      const res = await getDetail(w.QL.cookie, d.id);
      expect(res.body.data.movable).toBe(expected);
      await deleteBookings({ where: { id: d.id } });
    }
  });
});

describe("TC-122: lịch tuần có canMove / moved", () => {
  it("canMove đúng quy tắc; moved chỉ khi khác chỗ ban đầu (hoàn tác → false); +1 câu booking_moves cố định", async () => {
    const movedBooking = await mkD123(w);
    const plain = await mkD123(w, { startAt: vn("2026-12-10", "10:00") });
    const checkedIn = await mkD123(w, {
      status: BookingStatus.CHECKED_IN,
      startAt: vn("2026-12-11", "10:00"),
    });
    const started = await mkD123(w, { startAt: vn("2026-12-07", "08:00") });
    const undone = await mkD123(w, { startAt: vn("2026-12-08", "10:00") });
    await postMove(
      w.QL.cookie,
      movedBooking.id,
      moveBody(movedBooking, to(w.A2.id, "2026-12-10", "18:00")),
    );
    const m2 = await postMove(
      w.QL.cookie,
      undone.id,
      moveBody(undone, to(w.A2.id, "2026-12-08", "12:00")),
    );
    await postUndo(w.QL.cookie, undone.id, { moveId: m2.body.data.move.id });

    const findMany = vi.spyOn(prisma.bookingMove, "findMany");
    const res = await getCalendar(w.QL.cookie, week());
    expect(res.status).toBe(200);
    expect(findMany).toHaveBeenCalledTimes(1);
    const by = new Map(blocksOf(res.body).map((b) => [b.id, b]));
    expect(by.get(movedBooking.id)).toMatchObject({ canMove: true, moved: true });
    expect(by.get(plain.id)).toMatchObject({ canMove: true, moved: false });
    expect(by.get(checkedIn.id)).toMatchObject({ canMove: false, moved: false });
    expect(by.get(started.id)).toMatchObject({ canMove: false, moved: false });
    expect(by.get(undone.id)).toMatchObject({ canMove: true, moved: false });
  });
});

describe("TC-126: buổi định kỳ đã dời sang tuần khác giữ 'Buổi k/n' theo ngày gốc", () => {
  it("buổi 2/4 (Thứ Ba 15/12) dời sang Sân 2 ngày 22/12: chi tiết và lịch đều 2/4, có nhãn moved", async () => {
    const { ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-08",
      start: "18:00",
      weeks: 4,
    });
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: ids[1]! } });
    const res = await postMove(
      w.QL.cookie,
      b.id,
      moveBody(b, to(w.A2.id, "2026-12-22", "18:00"), "300000"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.booking.recurring.index).toBe(2);
    expect((await getDetail(w.QL.cookie, b.id)).body.data.recurring.index).toBe(2);
    const cal = await getCalendar(w.QL.cookie, { venueId: w.A.id, week: "2026-12-21" });
    const block = blocksOf(cal.body).find((x) => x.id === b.id);
    expect(block).toMatchObject({ moved: true, recurring: { index: 2 } });
    // buổi 3 ở Sân 1 cùng ngày vẫn là 3
    const third = blocksOf(cal.body).find((x) => x.id === ids[2]!);
    expect(third?.recurring?.index).toBe(3);
  });
});

describe("TC-123: lịch nhân viên không có canMove / moved", () => {
  it("khối đơn của /api/staff/venues/:slug/schedule giữ nguyên kiểu cũ", async () => {
    const d = await mkD123(w, { startAt: vn("2026-12-07", "18:00") });
    const res = await getSchedule(w.NV.cookie, w.A.slug);
    expect(res.status).toBe(200);
    const items = (
      res.body.data.courts as Array<{ bookings: Array<Record<string, unknown>> }>
    ).flatMap((c) => c.bookings);
    expect(items.some((b) => b["id"] === d.id)).toBe(true);
    for (const b of items) {
      expect(b).not.toHaveProperty("canMove");
      expect(b).not.toHaveProperty("moved");
    }
  });
});

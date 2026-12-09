import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { mkSeries } from "../../../test/adminBookingFixtures";
import { rule, setRules } from "../../../test/bookingFixtures";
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
  snapshotOf,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData, createCourt } from "../../../test/venueFixtures";
import { calcPriceDetail, toSlot } from "../pricing/pricing.calc";

// admin-calendar-dnd POST /api/admin/bookings/:id/move: TC-001..TC-030, TC-035, TC-040.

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
  await prisma.task.deleteMany({ where: { booking: { courtId: { in: courtIds() } } } });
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

const errorOf = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });

describe("TC-001, TC-002: dời thành công và ghi lịch sử", () => {
  it("200; đơn ở Sân 2 ngày 10/12 giữ 90 phút; status, userId không đổi; 1 dòng MOVE", async () => {
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    const b = res.body.data.booking;
    expect(b).toMatchObject({
      id: d.id,
      status: "CONFIRMED",
      startAt: "2026-12-10T11:00:00.000Z",
      endAt: "2026-12-10T12:30:00.000Z",
      court: { id: w.A2.id },
      totalPrice: "300000",
      movable: true,
    });
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.courtId).toBe(w.A2.id);
    expect(row.userId).toBe(w.KA.user.id);
    expect(row.status).toBe(BookingStatus.CONFIRMED);

    // TC-002
    const moves = await prisma.bookingMove.findMany({ where: { bookingId: d.id } });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      kind: "MOVE",
      actorId: w.QL.user.id,
      fromCourtId: w.A1.id,
      toCourtId: w.A2.id,
    });
    expect(moves[0]?.fromStartAt).toEqual(d.startAt);
    expect(moves[0]?.toStartAt).toEqual(vn("2026-12-10", "18:00"));
    expect(moves[0]?.fromPrice.toString()).toBe("300000");
    expect(moves[0]?.toPrice.toString()).toBe("300000");
    expect(res.body.data.move).toEqual({ id: moves[0]?.id, undoUntil: "2026-12-07T03:00:15.000Z" });
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
  });
});

describe("TC-003: dời trong cùng sân, chồng khoảng cũ", () => {
  it("18:30 → 200 (bỏ qua chính đơn); 18:30 – 20:00", async () => {
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A1.id, "2026-12-09", "18:30")));
    expect(res.status).toBe(200);
    expect(res.body.data.booking).toMatchObject({
      startAt: "2026-12-09T11:30:00.000Z",
      endAt: "2026-12-09T13:00:00.000Z",
    });
  });
});

describe("TC-004, TC-005: giá tính lại, giá kỳ vọng", () => {
  it("TC-004: expectedPrice cũ → 409 PRICE_CHANGED kèm giá mới, đơn không đổi, không dòng moves", async () => {
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-12", "18:00"), "300000"),
    );
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PRICE_CHANGED");
    expect(res.body.error.details.totalPrice).toBe("360000");
    expect(res.body.error.details.breakdown).toHaveLength(1);
    expect(await snapshotOf(d.id)).toEqual(before);
  });
  it("TC-005: giá đúng → 200, Decimal không phần lẻ, from_price / to_price", async () => {
    const d = await mkD123(w);
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-12", "18:00"), "360000"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.booking.totalPrice).toBe("360000");
    const move = await prisma.bookingMove.findFirstOrThrow({ where: { bookingId: d.id } });
    expect(move.fromPrice.toString()).toBe("300000");
    expect(move.toPrice.toString()).toBe("360000");
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.totalPrice.toString()).toBe("360000");
  });
});

describe("TC-006: giá theo phút qua nhiều khung (ADR-0005)", () => {
  it("17:30 – 19:00: 30 phút thường + 60 phút cao điểm, khớp calcPriceDetail", async () => {
    const court = await createCourt(w.A.id, w.pickleball.id, {
      name: "Sân giá",
      withPrices: false,
    });
    const rules = [rule("00:00", "18:00", 100_000), rule("18:00", "24:00", 300_000)];
    await setRules(court.id, rules, [4]); // Thứ Năm 10/12
    const d = await mkD123(w);
    const expected = calcPriceDetail(
      rules.map((r) => ({ ...toSlot(r), pricePerHour: new Prisma.Decimal(r.pricePerHour) })),
      17 * 60 + 30,
      19 * 60,
    );
    expect(expected?.totalPrice.toString()).toBe("350000");
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(court.id, "2026-12-10", "17:30"), "350000"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.booking.totalPrice).toBe("350000");
    await deleteBookings({ where: { courtId: court.id } });
  });
});

describe("TC-007..TC-012: các ca thành công khác", () => {
  it("TC-007: đơn bắt đầu sau 2 giờ vẫn dời được (không áp 24 giờ)", async () => {
    const d = await mkD123(w, { startAt: vn("2026-12-07", "12:00") });
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A1.id, "2026-12-08", "12:00")));
    expect(res.status).toBe(200);
  });

  it("TC-008: buổi 2/4 của chuỗi dời sang Sân 2; chuỗi và các buổi khác không đổi", async () => {
    const { series, ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-08",
      start: "18:00",
      weeks: 4,
    });
    const before = await Promise.all(ids.map((id) => snapshotOf(id)));
    const seriesBefore = await prisma.recurringBooking.findUniqueOrThrow({
      where: { id: series.id },
    });
    const b = before[1]!;
    const res = await postMove(
      w.QL.cookie,
      b.id,
      moveBody(b, to(w.A2.id, "2026-12-15", "18:00"), "300000"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.booking.recurring).toMatchObject({ id: series.id, index: 2, weeks: 4 });
    const after = await Promise.all(ids.map((id) => snapshotOf(id)));
    for (const i of [0, 2, 3]) expect(after[i]).toEqual(before[i]);
    expect(after[1]?.recurringId).toBe(series.id);
    expect(await prisma.recurringBooking.findUniqueOrThrow({ where: { id: series.id } })).toEqual(
      seriesBefore,
    );
  });

  it("TC-009: khách đủ 10 đơn sắp tới và 3 chuỗi vẫn bị dời bình thường, hạn mức không đổi", async () => {
    const singles = [];
    for (let i = 0; i < 10; i++) {
      singles.push(
        await mkB({
          userId: w.KB.user.id,
          courtId: w.A5.id,
          startAt: vn("2026-12-08", `${String(7 + i).padStart(2, "0")}:00`),
          minutes: 60,
          price: 200_000,
        }),
      );
    }
    for (let k = 0; k < 3; k++) {
      await mkSeries({
        userId: w.KB.user.id,
        courtId: w.A2.id,
        date: "2026-12-10",
        start: `${String(8 + 2 * k).padStart(2, "0")}:00`,
        weeks: 2,
      });
    }
    const count = async () => ({
      upcoming: await prisma.booking.count({
        where: { userId: w.KB.user.id, recurringId: null, startAt: { gt: N0 } },
      }),
      series: await prisma.recurringBooking.count({ where: { userId: w.KB.user.id } }),
    });
    const before = await count();
    const b = singles[0]!;
    const res = await postMove(
      w.QL.cookie,
      b.id,
      moveBody(b, to(w.A5.id, "2026-12-09", "07:00"), "200000"),
    );
    expect(res.status).toBe(200);
    expect(await count()).toEqual(before);
  });

  it("TC-010: công việc gắn đơn không đổi", async () => {
    const d = await mkD123(w);
    const task = await prisma.task.create({
      data: {
        title: "Chuẩn bị sân",
        status: TaskStatus.ASSIGNED,
        assigneeId: w.NV.user.id,
        createdById: w.QL.user.id,
        courtId: w.A1.id,
        bookingId: d.id,
        dueAt: vn("2026-12-09", "17:00"),
      },
    });
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(200);
    expect(await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).toEqual(task);
  });

  it("TC-011: đơn CANCELLED ở khung đích không tính trùng", async () => {
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-10", "18:00"),
      status: BookingStatus.CANCELLED,
    });
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(200);
  });

  it("TC-012: đơn trên sân đang ngừng vẫn dời đi được", async () => {
    const d = await mkD123(w);
    await prisma.court.update({ where: { id: w.A1.id }, data: { isActive: false } });
    try {
      const res = await postMove(
        w.QL.cookie,
        d.id,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      );
      expect(res.status).toBe(200);
    } finally {
      await prisma.court.update({ where: { id: w.A1.id }, data: { isActive: true } });
    }
  });
});

// Mỗi ca: gọi, kiểm mã, kiểm "đơn và lịch sử không đổi" (TC-035) và không chồng giờ
const expectFails = async (
  d: Awaited<ReturnType<typeof mkD123>>,
  body: unknown,
  status: number,
  code: string,
) => {
  const before = await snapshotOf(d.id);
  const res = await postMove(w.QL.cookie, d.id, body);
  expect(res.status).toBe(status);
  expect(errorOf(res)).toBe(code);
  expect(await snapshotOf(d.id)).toEqual(before);
  await expectNoOverlap(courtIds());
  return res;
};

describe("TC-013, TC-014: trùng giờ", () => {
  it("TC-013: đơn khác 19:00 – 20:00 ở Sân 2 → 409 BOOKING_CONFLICT", async () => {
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-10", "19:00"),
      minutes: 60,
    });
    const d = await mkD123(w);
    const res = await expectFails(
      d,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      409,
      "BOOKING_CONFLICT",
    );
    expect(res.body.error.message).toBe("Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác");
  });

  it("TC-014: chạm mép OK, lấn 1 phút thì 409", async () => {
    const d = await mkD123(w);
    // chạm mép: đơn khác 19:30 – 21:00 (end = otherStart) và 17:00 – 18:00 (start = otherEnd)
    await mkB({ userId: w.KB.user.id, courtId: w.A2.id, startAt: vn("2026-12-10", "19:30") });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-10", "17:00"),
      minutes: 60,
    });
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(ok.status).toBe(200);
    // lấn 1 phút: đơn khác 19:29 – 20:00 chồng khoảng 18:00 – 19:30 của đơn thứ hai
    const d2 = await mkB({
      userId: w.KA.user.id,
      courtId: w.A5.id,
      startAt: vn("2026-12-10", "18:00"),
      price: 300_000,
    });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A3.id,
      startAt: vn("2026-12-10", "19:29"),
      endAt: vn("2026-12-10", "20:00"),
    });
    // A3 khác môn: SPORT_MISMATCH chứ không phải trùng → dùng sân cùng môn: A2 chỗ khác ngày
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-11", "19:29"),
      endAt: vn("2026-12-11", "20:00"),
    });
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-11", "17:00"),
      minutes: 60,
    });
    await expectFails(
      d2,
      moveBody(d2, to(w.A2.id, "2026-12-11", "18:00")),
      409,
      "BOOKING_CONFLICT",
    );
  });
});

describe("TC-015..TC-017, TC-033: đơn không dời được", () => {
  it("TC-015: CHECKED_IN (tương lai và đã qua) → 422 BOOKING_NOT_MOVABLE", async () => {
    for (const date of ["2026-12-09", "2026-12-05"]) {
      const d = await mkD123(w, { status: BookingStatus.CHECKED_IN, startAt: vn(date, "18:00") });
      await expectFails(
        d,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
        422,
        "BOOKING_NOT_MOVABLE",
      );
    }
  });

  it("TC-016: biên startAt = now → 422; now − 1 phút trước giờ → 200; đang diễn ra / đã qua → 422", async () => {
    const start = vn("2026-12-09", "18:00");
    const d = await mkD123(w);
    vi.setSystemTime(start);
    await expectFails(
      d,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      422,
      "BOOKING_NOT_MOVABLE",
    );
    vi.setSystemTime(plus(start, 30 * 60_000));
    await expectFails(
      d,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      422,
      "BOOKING_NOT_MOVABLE",
    );
    vi.setSystemTime(plus(start, -60_000));
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(ok.status).toBe(200);
  });

  it("TC-017: CANCELLED (expected khớp) → 422 BOOKING_NOT_MOVABLE", async () => {
    const d = await mkD123(w, { status: BookingStatus.CANCELLED });
    await expectFails(
      d,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      422,
      "BOOKING_NOT_MOVABLE",
    );
  });
});

describe("TC-018..TC-021: đơn đã đổi sau khi Quản lý xem, đích = chỗ cũ", () => {
  it("TC-018: khách huỷ rồi dời với expected CONFIRMED → 409 BOOKING_CHANGED", async () => {
    const d = await mkD123(w);
    const stale = moveBody(d, to(w.A2.id, "2026-12-10", "18:00"));
    await prisma.booking.update({ where: { id: d.id }, data: { status: BookingStatus.CANCELLED } });
    const res = await postMove(w.QL.cookie, d.id, stale);
    expect(res.status).toBe(409);
    expect(errorOf(res)).toBe("BOOKING_CHANGED");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      BookingStatus.CANCELLED,
    );
  });

  it("TC-019: nhân viên check-in sau khi xem → 409 BOOKING_CHANGED", async () => {
    const d = await mkD123(w);
    const stale = moveBody(d, to(w.A2.id, "2026-12-10", "18:00"));
    await prisma.booking.update({
      where: { id: d.id },
      data: { status: BookingStatus.CHECKED_IN },
    });
    expect(errorOf(await postMove(w.QL.cookie, d.id, stale))).toBe("BOOKING_CHANGED");
  });

  it("TC-020: Quản lý khác đã dời; chỉ khác courtId hoặc chỉ khác startAt mili giây → 409", async () => {
    const d = await mkD123(w);
    const other = await postMove(
      w.QL2.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
    );
    expect(other.status).toBe(200);
    const stale = moveBody(d, to(w.A1.id, "2026-12-11", "18:00"));
    expect(errorOf(await postMove(w.QL.cookie, d.id, stale))).toBe("BOOKING_CHANGED");
    // chỉ khác courtId: đơn đang ở A2 10/12 18:00; expected.startAt đúng, courtId cũ
    const now = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    const onlyCourt = moveBody({ ...now, courtId: w.A1.id }, to(w.A2.id, "2026-12-11", "18:00"));
    expect(errorOf(await postMove(w.QL.cookie, d.id, onlyCourt))).toBe("BOOKING_CHANGED");
    // chỉ khác startAt 1 ms
    const onlyStart = moveBody(
      { ...now, startAt: new Date(now.startAt.getTime() + 1) },
      to(w.A2.id, "2026-12-11", "18:00"),
    );
    expect(errorOf(await postMove(w.QL.cookie, d.id, onlyStart))).toBe("BOOKING_CHANGED");
    expect(await prisma.bookingMove.count({ where: { bookingId: d.id } })).toBe(1);
  });

  it("TC-021: đích = đúng chỗ hiện tại → 422 NO_CHANGE, không dòng moves", async () => {
    const d = await mkD123(w);
    const res = await expectFails(
      d,
      moveBody(d, to(w.A1.id, "2026-12-09", "18:00")),
      422,
      "NO_CHANGE",
    );
    expect(res.body.error.message).toBe("Đơn đã ở đúng sân và giờ này");
  });
});

describe("TC-022..TC-029: đích sai", () => {
  it("TC-022: sân của cụm khác → 422 COURT_NOT_IN_VENUE", async () => {
    const d = await mkD123(w);
    const res = await expectFails(
      d,
      moveBody(d, to(w.B1.id, "2026-12-10", "18:00")),
      422,
      "COURT_NOT_IN_VENUE",
    );
    expect(res.body.error.message).toBe("Chỉ dời được sang sân trong cùng cụm");
  });

  it("TC-023: sân cầu lông (khác môn) → 422 SPORT_MISMATCH", async () => {
    const d = await mkD123(w);
    const res = await expectFails(
      d,
      moveBody(d, to(w.A3.id, "2026-12-10", "18:00")),
      422,
      "SPORT_MISMATCH",
    );
    expect(res.body.error.message).toBe("Chỉ dời được sang sân cùng môn");
  });

  it("TC-024: sân ngừng / cụm ngừng / môn ngừng → 422 COURT_UNAVAILABLE", async () => {
    const d = await mkD123(w);
    await expectFails(d, moveBody(d, to(w.A4.id, "2026-12-10", "18:00")), 422, "COURT_UNAVAILABLE");
    await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: false } });
    try {
      await expectFails(
        d,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
        422,
        "COURT_UNAVAILABLE",
      );
    } finally {
      await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: true } });
    }
    await prisma.sport.update({ where: { id: w.pickleball.id }, data: { isActive: false } });
    try {
      await expectFails(
        d,
        moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
        422,
        "COURT_UNAVAILABLE",
      );
    } finally {
      await prisma.sport.update({ where: { id: w.pickleball.id }, data: { isActive: true } });
    }
  });

  it("TC-025: startAt = now → PAST_TIME; now + 30 phút → 200; hôm qua → PAST_TIME", async () => {
    const d = await mkD123(w);
    await expectFails(d, moveBody(d, to(w.A2.id, "2026-12-07", "10:00")), 422, "PAST_TIME");
    await expectFails(d, moveBody(d, to(w.A2.id, "2026-12-06", "18:00")), 422, "PAST_TIME");
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-07", "10:30")));
    expect(ok.status).toBe(200);
  });

  it("TC-026: hôm nay + 84 → 200; + 85 → 422 OUT_OF_MOVE_WINDOW", async () => {
    const d = await mkD123(w);
    await expectFails(
      d,
      moveBody(d, to(w.A2.id, "2027-03-02", "18:00")),
      422,
      "OUT_OF_MOVE_WINDOW",
    );
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2027-03-01", "18:00")));
    expect(ok.status).toBe(200);
  });

  it("TC-027: biên giờ mở cửa 06:00 – 22:00 với đơn 90 phút", async () => {
    const cases: Array<[string, number]> = [
      ["20:30", 200],
      ["21:00", 422],
      ["05:30", 422],
      ["06:00", 200],
    ];
    for (const [time, status] of cases) {
      const d = await mkD123(w, { startAt: vn("2026-12-09", "09:00") });
      const body = moveBody(d, to(w.A2.id, "2026-12-10", time));
      if (status === 200) {
        expect((await postMove(w.QL.cookie, d.id, body)).status).toBe(200);
      } else {
        const res = await expectFails(d, body, 422, "OUTSIDE_OPENING_HOURS");
        expect(res.body.error.message).toContain("06:00 – 22:00");
      }
      await deleteBookings({ where: { courtId: w.A2.id } });
      await deleteBookings({ where: { id: d.id } });
    }
    // 24:00: đơn kết thúc đúng 24:00 → 200; vượt nửa đêm → 422
    await prisma.venue.update({ where: { id: w.A.id }, data: { closeTime: "24:00" } });
    try {
      const d = await mkD123(w);
      const over = await postMove(
        w.QL.cookie,
        d.id,
        moveBody(d, to(w.A2.id, "2026-12-10", "23:00")),
      );
      expect(errorOf(over)).toBe("OUTSIDE_OPENING_HOURS");
      const ok = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "22:30")));
      expect(ok.status).toBe(200);
    } finally {
      await prisma.venue.update({ where: { id: w.A.id }, data: { closeTime: "22:00" } });
    }
  });

  it("TC-028: sân đích chưa có bảng giá → 422 NO_PRICE_RULE", async () => {
    const bare = await createCourt(w.A.id, w.pickleball.id, {
      name: "Sân trống giá",
      withPrices: false,
    });
    const d = await mkD123(w);
    const res = await expectFails(
      d,
      moveBody(d, to(bare.id, "2026-12-10", "18:00")),
      422,
      "NO_PRICE_RULE",
    );
    expect(res.body.error.message).toBe("Sân chưa có giá cho khung giờ này");
  });

  it("TC-029: đơn không tồn tại, sân đích không tồn tại → 404 NOT_FOUND", async () => {
    const d = await mkD123(w);
    const missing = await postMove(
      w.QL.cookie,
      2_000_000_000,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({ code: "NOT_FOUND", message: "Không tìm thấy đơn" });
    const noCourt = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(2_000_000_000, "2026-12-10", "18:00")),
    );
    expect(noCourt.status).toBe(404);
    expect(errorOf(noCourt)).toBe("NOT_FOUND");
  });
});

describe("TC-030: dữ liệu gửi lên sai → 400", () => {
  it.each([
    ["startAt 18:15", { startAt: "2026-12-10T18:15:00+07:00" }],
    ["startAt giây ≠ 0", { startAt: "2026-12-10T18:00:30+07:00" }],
    ["startAt không múi giờ", { startAt: "2026-12-10T18:00:00" }],
    ["courtId âm", { courtId: -1 }],
    ["courtId chữ", { courtId: "abc" }],
    ["thiếu expected", { expected: undefined }],
  ])("%s", async (_name, over) => {
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    const res = await postMove(w.QL.cookie, d.id, {
      ...moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      ...over,
    });
    expect(res.status).toBe(400);
    expect(errorOf(res)).toBe("BAD_REQUEST");
    expect(await snapshotOf(d.id)).toEqual(before);
  });

  it("id đơn không phải số → 400", async () => {
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, "abc", moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(res.status).toBe(400);
  });
});

describe("TC-040: trường gài thêm bị bỏ", () => {
  it("endAt, userId, status, totalPrice do máy chủ tính / không đổi", async () => {
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, {
      ...moveBody(d, to(w.A2.id, "2026-12-10", "18:00")),
      endAt: "2030-01-01T00:00:00.000Z",
      userId: w.KB.user.id,
      status: "CHECKED_IN",
      totalPrice: "1",
    });
    expect(res.status).toBe(200);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.endAt).toEqual(vn("2026-12-10", "19:30"));
    expect(row.userId).toBe(w.KA.user.id);
    expect(row.status).toBe(BookingStatus.CONFIRMED);
    expect(row.totalPrice.toString()).toBe("300000");
  });
});

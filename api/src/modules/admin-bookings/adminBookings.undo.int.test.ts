import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, BookingStatusEventKind } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { DETAIL_KEYS, getDetail, postCancel } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { rule, setRules } from "../../../test/bookingFixtures";
import {
  type MoveWorld,
  N0,
  expectNoOverlap,
  mkB,
  mkD123,
  moveWorld,
  plus,
  vn,
} from "../../../test/moveFixtures";
import { codeOf, eventKinds, eventsOf, postUndoCancel } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power PR-1, hoàn tác huỷ hộ (Quản lý): TC-001..TC-020, TC-023, TC-026, TC-098, TC-101, TC-102.
// Hôm nay Thứ Hai 07/12/2026 10:00 giờ VN (N0); đơn #123 của khách An: Sân A1, Thứ Tư 09/12 18:00 – 19:30.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const REASON = "Sân 1 hỏng lưới";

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

const rowOf = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id } });
const cancel = (id: number, cookie = w.QL.cookie) => postCancel(cookie, id, { reason: REASON });
// Huỷ rồi trả eventId
const cancelOk = async (id: number, cookie = w.QL.cookie): Promise<number> => {
  const res = await cancel(id, cookie);
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};
const undo = (id: number, eventId: number, cookie = w.QL.cookie) =>
  postUndoCancel(cookie, id, { eventId });

describe("TC-001, TC-002: huỷ hộ ghi lịch sử và trả undo", () => {
  it("TC-001: 200, undo{eventId, undoUntil = +15s}, meta.serverTime, 1 dòng CANCEL cùng mili giây", async () => {
    const d = await mkD123(w);
    const res = await cancel(d.id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe(BookingStatus.CANCELLED);
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
    const events = await eventsOf(d.id);
    expect(events).toHaveLength(1);
    const e = events[0]!;
    expect(res.body.data.undo).toEqual({
      eventId: e.id,
      undoUntil: new Date(e.createdAt.getTime() + 15_000).toISOString(),
    });
    expect(e).toMatchObject({
      kind: BookingStatusEventKind.CANCEL,
      fromStatus: BookingStatus.CONFIRMED,
      toStatus: BookingStatus.CANCELLED,
      actorId: w.QL.user.id,
      actorRole: "ADMIN",
      reason: REASON,
    });
    expect((await rowOf(d.id)).cancelledAt).toEqual(e.createdAt);
  });

  it("TC-002: đơn PENDING → from_status = PENDING", async () => {
    const d = await mkD123(w, { status: BookingStatus.PENDING });
    await cancel(d.id);
    expect((await eventsOf(d.id))[0]?.fromStatus).toBe(BookingStatus.PENDING);
  });
});

describe("TC-003..TC-005: hoàn tác thành công", () => {
  it("TC-003: về CONFIRMED, cột huỷ NULL, giá / sân / giờ không đổi, thêm UNCANCEL, không có undo", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    vi.setSystemTime(plus(N0, 5_000));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data.status).toBe("CONFIRMED");
    expect(res.body.data.undo).toBeUndefined();
    const row = await rowOf(d.id);
    expect(row).toMatchObject({
      status: "CONFIRMED",
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      cancelledById: null,
      courtId: d.courtId,
    });
    expect(row.startAt).toEqual(d.startAt);
    expect(row.endAt).toEqual(d.endAt);
    expect(row.totalPrice.toString()).toBe("300000");
    const events = await eventsOf(d.id);
    expect(events.map((e) => e.kind)).toEqual(["CANCEL", "UNCANCEL"]);
    expect(events[1]).toMatchObject({ fromStatus: "CANCELLED", toStatus: "CONFIRMED" });
    // lý do và người huỷ vẫn còn ở dòng CANCEL
    expect(events[0]).toMatchObject({ reason: REASON, actorId: w.QL.user.id });
  });

  it("TC-004: đơn gốc PENDING → về PENDING", async () => {
    const d = await mkD123(w, { status: BookingStatus.PENDING });
    const eventId = await cancelOk(d.id);
    expect((await undo(d.id, eventId)).status).toBe(200);
    expect((await rowOf(d.id)).status).toBe("PENDING");
  });

  it("TC-005: giá vẫn 270000 (Decimal), không tính lại khi bảng giá đổi", async () => {
    const d = await mkD123(w, { price: 270_000 });
    const eventId = await cancelOk(d.id);
    await prisma.priceRule.updateMany({
      where: { courtId: w.A1.id },
      data: { pricePerHour: 999_000 },
    });
    try {
      const res = await undo(d.id, eventId);
      expect(res.status).toBe(200);
      expect(res.body.data.totalPrice).toBe("270000");
      expect((await rowOf(d.id)).totalPrice.toString()).toBe("270000");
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

describe("TC-006..TC-012: không còn hoàn tác được (422 UNDO_NOT_AVAILABLE)", () => {
  it.each([
    [30_000, 200],
    [30_001, 422],
  ])("TC-006: hoàn tác sau %d ms → %d", async (ms, status) => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    vi.setSystemTime(plus(N0, ms));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(status);
    if (status === 422) {
      expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
      expect((await rowOf(d.id)).status).toBe("CANCELLED");
      expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
    }
  });

  it("TC-007: Quản lý khác hoàn tác → 422, đơn vẫn CANCELLED", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    const res = await undo(d.id, eventId, w.QL2.cookie);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
  });

  it("TC-008: đơn bắt đầu sau 10 giây, hoàn tác sau 20 giây → 422 (đã qua giờ bắt đầu)", async () => {
    const d = await mkD123(w, { startAt: plus(N0, 10_000) });
    const eventId = await cancelOk(d.id);
    vi.setSystemTime(plus(N0, 20_000));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });

  it("TC-009: huỷ → hoàn tác → huỷ lại; eventId cũ 422, eventId mới 200; 4 dòng đúng thứ tự", async () => {
    const d = await mkD123(w);
    const first = await cancelOk(d.id);
    expect((await undo(d.id, first)).status).toBe(200);
    vi.setSystemTime(plus(N0, 1_000));
    const second = await cancelOk(d.id);
    const stale = await undo(d.id, first);
    expect(stale.status).toBe(422);
    expect(codeOf(stale)).toBe("UNDO_NOT_AVAILABLE");
    expect((await undo(d.id, second)).status).toBe(200);
    expect(await eventKinds(d.id)).toEqual(["CANCEL", "UNCANCEL", "CANCEL", "UNCANCEL"]);
  });

  it("TC-010: eventId của đơn khác, sai loại, không tồn tại, đơn không tồn tại → 404", async () => {
    const d = await mkD123(w);
    const other = await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-09", "18:00"),
      price: 300_000,
    });
    const otherEvent = await cancelOk(other.id);
    const mine = await cancelOk(d.id);
    // sự kiện loại CHECK_IN của đơn d
    const checkIn = await prisma.bookingStatusEvent.create({
      data: {
        bookingId: d.id,
        kind: "CHECK_IN",
        actorId: w.QL.user.id,
        actorRole: "ADMIN",
        fromStatus: "CONFIRMED",
        toStatus: "CHECKED_IN",
        createdAt: N0,
      },
    });
    for (const [id, eventId] of [
      [d.id, otherEvent],
      [d.id, checkIn.id],
      [d.id, 2_147_483_000],
      [2_147_483_000, mine],
    ] as const) {
      const res = await undo(id, eventId);
      expect(res.status).toBe(404);
      expect(codeOf(res)).toBe("NOT_FOUND");
    }
  });

  it("TC-011: hoàn tác hai lần cùng eventId → 200 rồi 422; đúng 1 dòng UNCANCEL", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    expect((await undo(d.id, eventId)).status).toBe(200);
    const again = await undo(d.id, eventId);
    expect(again.status).toBe(422);
    expect(codeOf(again)).toBe("UNDO_NOT_AVAILABLE");
    expect((await eventKinds(d.id)).filter((k) => k === "UNCANCEL")).toHaveLength(1);
  });

  it("TC-012: khách bị ngừng sau khi Quản lý huỷ → 422, đơn vẫn CANCELLED", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: false } });
    try {
      const res = await undo(d.id, eventId);
      expect(res.status).toBe(422);
      expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
      expect((await rowOf(d.id)).status).toBe("CANCELLED");
    } finally {
      await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: true } });
    }
  });
});

describe("TC-013, TC-014: Quản lý không bị hạn mức / trạng thái sân", () => {
  it("TC-013: khách đã đủ 10 đơn sắp tới → Quản lý vẫn hoàn tác 200", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    for (let i = 0; i < 10; i++) {
      await mkB({
        userId: w.KA.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-12-10", `${String(6 + i).padStart(2, "0")}:00`),
        minutes: 60,
        price: 200_000,
      });
    }
    expect((await undo(d.id, eventId)).status).toBe(200);
  });

  it("TC-014: sân ngừng, giá bị xoá → vẫn hoàn tác 200 (không kiểm lại sân, cụm, bảng giá)", async () => {
    const d = await mkD123(w, { courtId: w.A5.id });
    const eventId = await cancelOk(d.id);
    await prisma.court.update({ where: { id: w.A5.id }, data: { isActive: false } });
    await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: false } });
    await prisma.priceRule.deleteMany({ where: { courtId: w.A5.id } });
    try {
      const res = await undo(d.id, eventId);
      expect(res.status).toBe(200);
      expect(res.body.data.totalPrice).toBe("300000");
    } finally {
      await prisma.court.update({ where: { id: w.A5.id }, data: { isActive: true } });
      await prisma.venue.update({ where: { id: w.A.id }, data: { isActive: true } });
      await setRules(w.A5.id, [rule("00:00", "24:00", 200_000)], [1, 2, 3, 4, 5]);
      await setRules(w.A5.id, [rule("00:00", "24:00", 240_000)], [0, 6]);
    }
  });
});

describe("TC-015..TC-017: khung giờ đã có người đặt (409 BOOKING_CONFLICT)", () => {
  const occupy = (
    courtId: number,
    start: string,
    minutes: number,
    status: BookingStatus = "CONFIRMED",
  ) =>
    mkB({
      userId: w.KB.user.id,
      courtId,
      startAt: vn("2026-12-09", start),
      minutes,
      price: 1,
      status,
    });

  it("TC-015: khách khác đặt đúng khung → 409, đơn vẫn CANCELLED, không UNCANCEL", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await occupy(w.A1.id, "18:00", 90);
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe("BOOKING_CONFLICT");
    expect(res.body.error.message).toBe("Không hoàn tác được: khung giờ này vừa có người đặt");
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
    expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
  });

  it.each([
    ["A chạm đầu 16:30 – 18:00", "A1", "16:30", 90, 200],
    ["B chạm cuối 19:30 – 21:00", "A1", "19:30", 90, 200],
    ["C lấn 17:30 – 18:30", "A1", "17:30", 60, 409],
    ["D cùng giờ nhưng Sân 2", "A2", "18:00", 90, 200],
  ])("TC-016: %s", async (_name, court, start, minutes, status) => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await occupy(court === "A1" ? w.A1.id : w.A2.id, start, minutes);
    expect((await undo(d.id, eventId)).status).toBe(status);
  });

  it("TC-017: khung bị chiếm bởi đơn đã huỷ → 200", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await occupy(w.A1.id, "18:00", 90, BookingStatus.CANCELLED);
    expect((await undo(d.id, eventId)).status).toBe(200);
  });
});

describe("TC-018, TC-019, TC-020: thứ tự lỗi, validate, rollback", () => {
  it("TC-018a: khung bị chiếm VÀ quá 30 giây → 422 trước 409", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-09", "18:00"),
      price: 1,
    });
    vi.setSystemTime(plus(N0, 40_000));
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });

  it("TC-019: body sai → 400; trường lạ bị bỏ, trạng thái đích lấy từ DB", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    for (const body of [
      {},
      { eventId: "abc" },
      { eventId: 0 },
      { eventId: -1 },
      { eventId: 1.5 },
      { eventId: [eventId] },
    ]) {
      const res = await postUndoCancel(w.QL.cookie, d.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(codeOf(res)).toBe("BAD_REQUEST");
    }
    expect((await postUndoCancel(w.QL.cookie, "abc", { eventId })).status).toBe(400);
    const res = await postUndoCancel(w.QL.cookie, d.id, {
      eventId,
      status: "CHECKED_IN",
      userId: w.KB.user.id,
      fromStatus: "PENDING",
    });
    expect(res.status).toBe(200);
    const row = await rowOf(d.id);
    expect(row.status).toBe("CONFIRMED");
    expect(row.userId).toBe(w.KA.user.id);
  });

  it("TC-020: mọi lỗi → bookings và lịch sử không đổi (rollback)", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-09", "18:00"),
      price: 1,
    });
    const before = { row: await rowOf(d.id), events: await eventsOf(d.id) };
    expect((await undo(d.id, eventId)).status).toBe(409);
    expect((await undo(d.id, eventId, w.QL2.cookie)).status).toBe(422);
    expect((await undo(d.id, 2_147_483_000)).status).toBe(404);
    expect(await rowOf(d.id)).toEqual(before.row);
    expect(await eventsOf(d.id)).toEqual(before.events);
  });
});

describe("TC-023, TC-026: huỷ lỗi không ghi lịch sử; chuẩn hoá lý do", () => {
  it("TC-023: đã huỷ (409), không huỷ được (422), không có đơn (404) → không có dòng lịch sử", async () => {
    const d = await mkD123(w);
    await cancelOk(d.id);
    const again = await cancel(d.id);
    expect(again.status).toBe(409);
    expect(codeOf(again)).toBe("BOOKING_ALREADY_CANCELLED");
    const started = await mkD123(w, { startAt: plus(N0, -60_000), endAt: plus(N0, 3_600_000) });
    const late = await cancel(started.id);
    expect(late.status).toBe(422);
    expect(codeOf(late)).toBe("BOOKING_NOT_CANCELLABLE");
    expect((await cancel(2_147_483_000)).status).toBe(404);
    expect(await eventsOf(started.id)).toHaveLength(0);
    expect(await eventsOf(d.id)).toHaveLength(1);
  });

  it("TC-026: lý do có khoảng trắng thừa được chuẩn hoá; 300 ký tự được, 301 ký tự → 400", async () => {
    const a = await mkD123(w);
    const res = await postCancel(w.QL.cookie, a.id, { reason: "  Sân   hỏng \n lưới  " });
    expect(res.status).toBe(200);
    expect((await eventsOf(a.id))[0]?.reason).toBe("Sân hỏng lưới");
    const b = await mkD123(w, { courtId: w.A2.id });
    expect((await postCancel(w.QL.cookie, b.id, { reason: "a".repeat(300) })).status).toBe(200);
    expect((await eventsOf(b.id))[0]?.reason).toHaveLength(300);
    const c = await mkD123(w, { courtId: w.A3.id });
    const long = await postCancel(w.QL.cookie, c.id, { reason: "a".repeat(301) });
    expect(long.status).toBe(400);
    expect(await eventsOf(c.id)).toHaveLength(0);
  });
});

describe("TC-098, TC-101, TC-102: GET chi tiết và tương thích response", () => {
  it("TC-098: statusEvents theo id tăng dần, đủ trường; moves giữ nguyên", async () => {
    const d = await mkD123(w);
    const first = await cancelOk(d.id);
    await undo(d.id, first);
    vi.setSystemTime(plus(N0, 1_000));
    await cancelOk(d.id);
    const res = await getDetail(w.QL.cookie, d.id);
    expect(res.status).toBe(200);
    const events = res.body.data.statusEvents as Array<Record<string, unknown>>;
    expect(events.map((e) => e["kind"])).toEqual(["CANCEL", "UNCANCEL", "CANCEL"]);
    const ids = events.map((e) => e["id"] as number);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(Object.keys(events[0]!).sort()).toEqual(
      ["actor", "at", "fromStatus", "id", "kind", "reason", "toStatus"].sort(),
    );
    expect(events[0]).toMatchObject({
      actor: { name: "Nguyễn Văn Quản", role: "ADMIN" },
      fromStatus: "CONFIRMED",
      toStatus: "CANCELLED",
      reason: REASON,
    });
    expect(res.body.data.moves).toEqual([]);
  });

  it("TC-101: response huỷ chỉ THÊM undo và meta.serverTime so với chi tiết (tương thích ngược)", async () => {
    const d = await mkD123(w);
    const res = await cancel(d.id);
    expect(Object.keys(res.body.data).sort()).toEqual([...DETAIL_KEYS, "undo"].sort());
    expect(res.body.data.undo.undoUntil).toMatch(/Z$/);
    expect(res.body.meta.serverTime).toMatch(/Z$/);
  });

  it("TC-102 / T-3: người làm không còn tên → actor { name: null, role }, không lỗi 500", async () => {
    const d = await mkD123(w);
    await prisma.bookingStatusEvent.create({
      data: {
        bookingId: d.id,
        kind: "CHECK_IN",
        actorId: 2_147_483_000,
        actorRole: "STAFF",
        fromStatus: "CONFIRMED",
        toStatus: "CHECKED_IN",
        createdAt: N0,
      },
    });
    const res = await getDetail(w.QL.cookie, d.id);
    expect(res.status).toBe(200);
    expect(res.body.data.statusEvents[0].actor).toEqual({ name: null, role: "STAFF" });
  });
});

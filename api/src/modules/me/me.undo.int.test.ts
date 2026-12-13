import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { postCancel } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { createCustomer } from "../../../test/bookingFixtures";
import { cancelMine, listMine } from "../../../test/meFixtures";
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
import { cancelSeries, createRecurringRow } from "../../../test/recurringFixtures";
import {
  codeOf,
  eventKinds,
  eventsOf,
  postMeUndoCancel,
  postUndoCancel,
} from "../../../test/undoFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// ux-power PR-1, khách huỷ và hoàn tác: TC-024, TC-030..TC-037, TC-039, TC-018b.
// Hôm nay Thứ Hai 07/12/2026 10:00 giờ VN (N0); #123 của khách An (KA): Sân 1, Thứ Tư 09/12 18:00 – 19:30.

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
  await expectNoOverlap(courtIds());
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
const cancelOk = async (id: number, cookie = w.KA.cookie): Promise<number> => {
  const res = await cancelMine(cookie, id);
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};
const undo = (id: number, eventId: number, cookie = w.KA.cookie) =>
  postMeUndoCancel(cookie, id, { eventId });
// n đơn lẻ sắp tới của khách (mỗi đơn một ngày / sân khác nhau, không trùng nhau)
const fillUpcoming = async (userId: number, n: number) => {
  for (let i = 0; i < n; i++) {
    await mkB({
      userId,
      courtId: w.A2.id,
      startAt: vn("2026-12-12", `${String(6 + i).padStart(2, "0")}:00`),
      minutes: 60,
      price: 200_000,
    });
  }
};

describe("TC-024, TC-030: khách huỷ và hoàn tác", () => {
  it("TC-024: huỷ → 200 có undo + meta.serverTime; dòng CANCEL của khách, reason NULL", async () => {
    const d = await mkD123(w);
    const res = await cancelMine(w.KA.cookie, d.id);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: d.id, status: "CANCELLED" });
    expect(res.body.meta.serverTime).toBe(N0.toISOString());
    const [e] = await eventsOf(d.id);
    expect(res.body.data.undo).toEqual({
      eventId: e!.id,
      undoUntil: new Date(e!.createdAt.getTime() + 15_000).toISOString(),
    });
    expect(e).toMatchObject({
      kind: "CANCEL",
      actorId: w.KA.user.id,
      actorRole: "CUSTOMER",
      fromStatus: "CONFIRMED",
      reason: null,
    });
  });

  it("TC-030: hoàn tác → 200 về trạng thái cũ, thấy ở tab Sắp tới, giá không đổi", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: d.id, status: "CONFIRMED", totalPrice: "300000" });
    expect(res.body.data.undo).toBeUndefined();
    const list = await listMine(w.KA.cookie, { tab: "upcoming" });
    expect(list.body.data.map((b: { id: number }) => b.id)).toContain(d.id);
    expect(await eventKinds(d.id)).toEqual(["CANCEL", "UNCANCEL"]);
  });
});

describe("TC-031: hạn mức 10 đơn sắp tới", () => {
  it("(a) 9 đơn khác → 200 (thành đúng 10)", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await fillUpcoming(w.KA.user.id, 9);
    expect((await undo(d.id, eventId)).status).toBe(200);
  });

  it("(b) 10 đơn khác → 422 BOOKING_LIMIT_REACHED, đơn vẫn CANCELLED", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await fillUpcoming(w.KA.user.id, 10);
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("BOOKING_LIMIT_REACHED");
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
    expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
  });
});

describe("TC-032..TC-034: buổi của chuỗi định kỳ", () => {
  // Chuỗi 3 buổi của KA, bắt đầu 09/12 trên A1 (buổi đầu cách N0 hơn 24 giờ nên khách huỷ được)
  const mkSeries = (userId: number, courtId: number, date: string, start: string, weeks = 3) =>
    createRecurringRow({ userId, courtId, date, start, minutes: 60, weeks });

  it("TC-032: chuỗi còn buổi khác đang giữ chỗ → hoàn tác 200 dù khách đã đủ 3 chuỗi", async () => {
    const { ids } = await mkSeries(w.KA.user.id, w.A1.id, "2026-12-09", "18:00");
    await mkSeries(w.KA.user.id, w.A2.id, "2026-12-14", "06:00");
    await mkSeries(w.KA.user.id, w.A3.id, "2026-12-14", "08:00");
    await mkSeries(w.KA.user.id, w.A5.id, "2026-12-14", "10:00");
    const eventId = await cancelOk(ids[0]!);
    expect((await undo(ids[0]!, eventId)).status).toBe(200);
  });

  it("TC-033: huỷ buổi cuối còn lại của chuỗi, khách đã có 3 chuỗi khác → 422 RECURRING_LIMIT_REACHED", async () => {
    const { ids } = await mkSeries(w.KA.user.id, w.A1.id, "2026-12-09", "18:00", 2);
    // buổi 2 đã huỷ từ trước: huỷ nốt buổi 1 thì chuỗi hết buổi giữ chỗ
    await prisma.booking.update({
      where: { id: ids[1]! },
      data: { status: "CANCELLED", cancelledAt: N0, cancelledBy: "CUSTOMER" },
    });
    await mkSeries(w.KA.user.id, w.A2.id, "2026-12-14", "06:00");
    await mkSeries(w.KA.user.id, w.A3.id, "2026-12-14", "08:00");
    await mkSeries(w.KA.user.id, w.A5.id, "2026-12-14", "10:00");
    const eventId = await cancelOk(ids[0]!);
    const res = await undo(ids[0]!, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("RECURRING_LIMIT_REACHED");
    expect((await rowOf(ids[0]!)).status).toBe("CANCELLED");
  });

  it("TC-034: khách đã có 1 chuỗi hoạt động cùng cụm → 422 RECURRING_VENUE_LIMIT_REACHED", async () => {
    const { ids } = await mkSeries(w.KA.user.id, w.A1.id, "2026-12-09", "18:00", 2);
    await prisma.booking.update({
      where: { id: ids[1]! },
      data: { status: "CANCELLED", cancelledAt: N0, cancelledBy: "CUSTOMER" },
    });
    await mkSeries(w.KA.user.id, w.A2.id, "2026-12-14", "06:00"); // cùng cụm A
    const eventId = await cancelOk(ids[0]!);
    const res = await undo(ids[0]!, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("RECURRING_VENUE_LIMIT_REACHED");
  });
});

describe("TC-035..TC-039: quyền và vai trò", () => {
  it("TC-035: khách A hoàn tác đơn của khách B (đúng eventId) → 404, đơn B không đổi", async () => {
    const d = await mkD123(w, { userId: w.KB.user.id });
    const eventId = await cancelOk(d.id, w.KB.cookie);
    const res = await undo(d.id, eventId, w.KA.cookie);
    expect(res.status).toBe(404);
    expect(codeOf(res)).toBe("NOT_FOUND");
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
    expect(await eventKinds(d.id)).toEqual(["CANCEL"]);
  });

  it("TC-036: Quản lý huỷ hộ → khách hoàn tác 422; khách huỷ → Quản lý dùng route admin 422", async () => {
    const a = await mkD123(w);
    const adminCancel = await postCancel(w.QL.cookie, a.id, { reason: "Sân hỏng lưới" });
    const r1 = await undo(a.id, adminCancel.body.data.undo.eventId);
    expect(r1.status).toBe(422);
    expect(codeOf(r1)).toBe("UNDO_NOT_AVAILABLE");

    const b = await mkD123(w, { courtId: w.A2.id });
    const customerEvent = await cancelOk(b.id);
    const r2 = await postUndoCancel(w.QL.cookie, b.id, { eventId: customerEvent });
    expect(r2.status).toBe(422);
    expect(codeOf(r2)).toBe("UNDO_NOT_AVAILABLE");
    expect((await rowOf(b.id)).status).toBe("CANCELLED");
  });

  it("TC-037: khách bị ngừng giữa chừng → 401 SESSION_EXPIRED, đơn vẫn CANCELLED", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: false } });
    try {
      const res = await undo(d.id, eventId);
      expect(res.status).toBe(401);
      expect(codeOf(res)).toBe("SESSION_EXPIRED");
      expect((await rowOf(d.id)).status).toBe("CANCELLED");
    } finally {
      await prisma.user.update({ where: { id: w.KA.user.id }, data: { isActive: true } });
    }
  });

  it("TC-039: chưa đăng nhập 401; Admin / Staff trên route khách 403", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    expect((await postMeUndoCancel(undefined, d.id, { eventId })).status).toBe(401);
    for (const cookie of [w.QL.cookie, w.NV.cookie]) {
      const res = await undo(d.id, eventId, cookie);
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe("FORBIDDEN");
    }
    expect((await rowOf(d.id)).status).toBe("CANCELLED");
  });

  it("TC-039b: body sai → 400; khách khác (cookie rác) không ảnh hưởng", async () => {
    const d = await mkD123(w);
    await cancelOk(d.id);
    for (const body of [{}, { eventId: "x" }, { eventId: 0 }]) {
      expect((await postMeUndoCancel(w.KA.cookie, d.id, body)).status).toBe(400);
    }
    const stranger = await createCustomer();
    expect(await cookieFor(stranger.user)).toBeTruthy();
  });
});

describe("TC-018b: thứ tự lỗi 409 trước 422 hạn mức", () => {
  it("khung bị chiếm VÀ khách đủ 10 đơn → 409 BOOKING_CONFLICT", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-09", "18:00"),
      price: 1,
    });
    await fillUpcoming(w.KA.user.id, 10);
    const res = await undo(d.id, eventId);
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe("BOOKING_CONFLICT");
  });
});

describe("L-3: hoàn tác một buổi không hồi sinh chuỗi vừa huỷ", () => {
  it("huỷ buổi 1 → huỷ cả chuỗi → hoàn tác buổi 1: 422 UNDO_NOT_AVAILABLE, chuỗi vẫn huỷ", async () => {
    const { ids } = await createRecurringRow({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-09",
      start: "18:00",
      minutes: 60,
      weeks: 3,
    });
    const eventId = await cancelOk(ids[0]!);
    vi.setSystemTime(plus(N0, 5_000));
    expect((await cancelSeries(w.KA.cookie, (await rowOf(ids[1]!)).recurringId!)).status).toBe(200);
    const res = await undo(ids[0]!, eventId);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
    for (const id of ids) expect((await rowOf(id)).status).toBe("CANCELLED");
    expect(await eventKinds(ids[0]!)).toEqual(["CANCEL"]);
  });
});

describe("L-2: giờ kiểm hạn và createdAt lấy sau khi giữ khoá", () => {
  it("UNCANCEL.createdAt = đồng hồ lúc hoàn tác, không phải lúc nhận request", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    vi.setSystemTime(plus(N0, 12_000));
    expect((await undo(d.id, eventId)).status).toBe(200);
    const events = await eventsOf(d.id);
    expect(events[1]!.createdAt.getTime()).toBe(plus(N0, 12_000).getTime());
  });
});

describe("hoàn tác quá hạn của khách", () => {
  it("30 000 ms được, 30 001 ms → 422", async () => {
    const a = await mkD123(w);
    const ea = await cancelOk(a.id);
    vi.setSystemTime(plus(N0, 30_000));
    expect((await undo(a.id, ea)).status).toBe(200);
    vi.setSystemTime(N0);
    const b = await mkD123(w, { courtId: w.A2.id });
    const eb = await cancelOk(b.id);
    vi.setSystemTime(plus(N0, 30_001));
    const res = await undo(b.id, eb);
    expect(res.status).toBe(422);
    expect(codeOf(res)).toBe("UNDO_NOT_AVAILABLE");
  });
});

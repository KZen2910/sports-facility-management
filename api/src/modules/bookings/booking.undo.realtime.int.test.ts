import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { postCancel } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { ensureTestDatabase } from "../../../test/db";
import { type MoveWorld, N0, mkB, mkD123, moveWorld, plus, vn } from "../../../test/moveFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { postUndoCancel, postUndoCheckIn } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { publishSlots } from "../browse/slots.events";

// ux-power PR-1, real-time lưới giờ (BR-15): TC-088..TC-091. Huỷ và hoàn tác huỷ phát đúng 1 lần
// { kind: "bookings", bookingIds } SAU commit; lỗi, check-in và hoàn tác check-in không phát. Vị trí
// của lời gọi (sau withDeadlockRetry) được kiểm tĩnh ở slots.coverage.test.ts.
vi.mock("../browse/slots.events", async (importOriginal) => {
  const original = await importOriginal<typeof import("../browse/slots.events")>();
  return { ...original, publishSlots: vi.fn(original.publishSlots) };
});

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const published = vi.mocked(publishSlots);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  published.mockClear();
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

const cancelOk = async (id: number) => {
  const res = await postCancel(w.QL.cookie, id, { reason: "Sân hỏng" });
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};

describe("TC-088, TC-089: huỷ và hoàn tác huỷ phát đúng 1 lần", () => {
  it("TC-088: huỷ thành công → 1 lần { kind: bookings, bookingIds: [id] }; đơn đã CANCELLED khi phát", async () => {
    const d = await mkD123(w);
    await cancelOk(d.id);
    expect(published).toHaveBeenCalledTimes(1);
    expect(published).toHaveBeenCalledWith({ kind: "bookings", bookingIds: [d.id] });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CANCELLED",
    );
  });

  it("TC-089: hoàn tác huỷ thành công → thêm đúng 1 lần phát, đúng bookingIds", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    published.mockClear();
    const res = await postUndoCancel(w.QL.cookie, d.id, { eventId });
    expect(res.status).toBe(200);
    expect(published).toHaveBeenCalledTimes(1);
    expect(published).toHaveBeenCalledWith({ kind: "bookings", bookingIds: [d.id] });
  });
});

describe("TC-090, TC-091: không phát khi lỗi, check-in, hoàn tác check-in", () => {
  it("TC-090: hoàn tác lỗi 404 / 409 / 422 → không phát", async () => {
    const d = await mkD123(w);
    const eventId = await cancelOk(d.id);
    await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-09", "18:00"),
      price: 1,
    });
    published.mockClear();
    expect((await postUndoCancel(w.QL.cookie, d.id, { eventId: 2_000_000_000 })).status).toBe(404);
    expect((await postUndoCancel(w.QL.cookie, d.id, { eventId })).status).toBe(409);
    expect((await postUndoCancel(w.QL2.cookie, d.id, { eventId })).status).toBe(422);
    expect(published).not.toHaveBeenCalled();
  });

  it("TC-090b: huỷ lỗi (đã huỷ) → không phát", async () => {
    const d = await mkD123(w, { status: "CANCELLED" });
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Sân hỏng" })).status).toBe(409);
    expect(published).not.toHaveBeenCalled();
  });

  it("TC-091: check-in và hoàn tác check-in → không phát (đơn vẫn giữ chỗ)", async () => {
    const d = await mkD123(w, { startAt: plus(N0, 10 * 60_000), minutes: 60 });
    const checkIn = await postCheckIn(w.NV.cookie, d.id);
    expect(checkIn.status).toBe(200);
    const undo = await postUndoCheckIn(w.NV.cookie, d.id, {
      eventId: checkIn.body.data.undo.eventId,
    });
    expect(undo.status).toBe(200);
    expect(published).not.toHaveBeenCalled();
  });
});

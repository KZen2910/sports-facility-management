import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { deleteBookings } from "../../../prisma/seedCleanup";
import { postCancel } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  moveBody,
  mkD123,
  moveWorld,
  postMove,
} from "../../../test/moveFixtures";
import { eventKinds, eventsOf, postUndoCancel } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power PR-1, bảng booking_status_events (ADR-0022): TC-027 (lược đồ), TC-028 (dọn dữ liệu),
// TC-029 (độc lập với booking_moves).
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

describe("TC-027: lược đồ booking_status_events", () => {
  it("chỉ có khoá ngoại booking_id → bookings; KHÔNG có khoá ngoại actor_id → users; index (booking_id, id); created_at / notified_at là datetime(3)", async () => {
    const fks = await prisma.$queryRaw<
      Array<{ col: string; ref: string; rule: string }>
    >`SELECT k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref, r.DELETE_RULE AS \`rule\`
      FROM information_schema.KEY_COLUMN_USAGE k
      JOIN information_schema.REFERENTIAL_CONSTRAINTS r
        ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
      WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = 'booking_status_events'
        AND k.REFERENCED_TABLE_NAME IS NOT NULL`;
    expect(fks).toEqual([{ col: "booking_id", ref: "bookings", rule: "RESTRICT" }]);

    const idx = await prisma.$queryRaw<Array<{ name: string; col: string; seq: number }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col, SEQ_IN_INDEX AS seq
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking_status_events'
        AND INDEX_NAME <> 'PRIMARY' ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    expect(idx.map((i) => i.col)).toEqual(["booking_id", "id"]);
    // không có index riêng cho actor_id (không khoá ngoại → không cần)
    expect(idx.some((i) => i.col === "actor_id")).toBe(false);

    const cols = await prisma.$queryRaw<Array<{ name: string; type: string }>>`
      SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking_status_events'
        AND COLUMN_NAME IN ('created_at', 'notified_at')`;
    expect(Object.fromEntries(cols.map((c) => [c.name, c.type]))).toEqual({
      created_at: "datetime(3)",
      notified_at: "datetime(3)",
    });
  });
});

describe("TC-028: seedCleanup xoá lịch sử trước đơn", () => {
  it("deleteBookings xoá được đơn đã có dòng booking_status_events (RESTRICT không chặn)", async () => {
    const d = await mkD123(w);
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Sân hỏng" })).status).toBe(200);
    expect(await eventsOf(d.id)).toHaveLength(1);
    const res = await deleteBookings({ where: { id: d.id } });
    expect(res.count).toBe(1);
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: d.id } })).toBe(0);
    expect(await prisma.booking.count({ where: { id: d.id } })).toBe(0);
  });

  it("xoá thẳng đơn có lịch sử bị chặn bởi khoá ngoại RESTRICT", async () => {
    const d = await mkD123(w);
    await postCancel(w.QL.cookie, d.id, { reason: "Sân hỏng" });
    await expect(prisma.booking.delete({ where: { id: d.id } })).rejects.toThrow();
  });
});

describe("TC-029: hai bảng lịch sử độc lập", () => {
  it("dời → hoàn tác dời (booking_moves) và huỷ → hoàn tác huỷ (booking_status_events) không ảnh hưởng nhau", async () => {
    const d = await mkD123(w);
    const moved = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, { courtId: w.A2.id, date: "2026-12-10", time: "18:00" }),
    );
    expect(moved.status).toBe(200);
    expect(await eventsOf(d.id)).toHaveLength(0);
    const cancel = await postCancel(w.QL.cookie, d.id, { reason: "Sân hỏng" });
    expect(cancel.status).toBe(200);
    expect(
      (await postUndoCancel(w.QL.cookie, d.id, { eventId: cancel.body.data.undo.eventId })).status,
    ).toBe(200);
    expect(await eventKinds(d.id)).toEqual(["CANCEL", "UNCANCEL"]);
    expect(await prisma.bookingMove.count({ where: { bookingId: d.id } })).toBe(1);
    const detail = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(detail.courtId).toBe(w.A2.id);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { createMeRouter } from "../me/me.routes";
import { deleteBookings } from "../../../test/bookingCleanup";
import { createCustomer } from "../../../test/bookingFixtures";
import { allLogLines, spyLogs } from "../../../test/emailFixtures";
import { postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import { type MoveWorld, N0, mkB, mkD123, moveWorld, plus, vn } from "../../../test/moveFixtures";
import { CS, deactivateBody } from "../../../test/peopleFixtures";
import { createRecurringRow } from "../../../test/recurringFixtures";
import { getSchedule, postCheckIn } from "../../../test/staffFixtures";
import {
  eventsOf,
  postMeUndoCancel,
  postUndoCancel,
  postUndoCheckIn,
} from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power PR-1: TC-025 (huỷ chuỗi / ngừng khách không ghi lịch sử), TC-040 (khách hoàn tác không có
// limiter riêng), TC-097 (log), TC-100 (không lộ lịch sử cho khách / nhân viên), TC-106 (múi giờ).
let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const REASON = "Lý do riêng tư ZZQA";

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

describe("TC-025: huỷ chuỗi và ngừng khách không ghi lịch sử, không có hoàn tác", () => {
  it("Quản lý huỷ phần còn lại của chuỗi: response không có undo, 0 dòng lịch sử", async () => {
    const { series, ids } = await createRecurringRow({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-09",
      start: "18:00",
      minutes: 60,
      weeks: 3,
    });
    const res = await postCancelSeries(w.QL.cookie, series.id, { reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ recurringId: series.id, cancelledCount: 3 });
    expect(JSON.stringify(res.body)).not.toContain("undo");
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: { in: ids } } })).toBe(0);
    // không có API hoàn tác dùng được: không có eventId nào cho các đơn này
    expect((await postUndoCancel(w.QL.cookie, ids[0]!, { eventId: 1 })).status).toBe(404);
  });

  it("khách huỷ cả chuỗi: không undo, 0 dòng lịch sử", async () => {
    const { series, ids } = await createRecurringRow({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-12",
      start: "18:00",
      minutes: 60,
      weeks: 3,
    });
    const res = await request(app)
      .post(`/api/me/recurring-bookings/${series.id}/cancel`)
      .set("Cookie", w.KA.cookie);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("undo");
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: { in: ids } } })).toBe(0);
  });

  it("ngừng khách kèm huỷ đơn sắp tới: 0 dòng lịch sử", async () => {
    const kc = await createCustomer({ name: "Khách bị ngừng" });
    const d = await mkD123(w, { userId: kc.user.id });
    const res = await CS(w.QL.cookie, kc.user.id, deactivateBody());
    expect(res.status).toBe(200);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CANCELLED",
    );
    expect(await eventsOf(d.id)).toHaveLength(0);
  });
});

describe("TC-040: router khách không có limiter riêng cho hoàn tác", () => {
  it("hoàn tác huỷ có đúng các lớp của huỷ + 1 lớp validate body (không có limiter)", () => {
    const router = createMeRouter();
    const layerOf = (path: string) =>
      (
        router.stack as unknown as Array<{
          route?: { path: string; methods: Record<string, boolean>; stack: unknown[] };
        }>
      ).find((l) => l.route?.path === path && l.route.methods["post"]);
    const cancel = layerOf("/bookings/:id/cancel");
    const undo = layerOf("/bookings/:id/cancel/undo");
    expect(cancel).toBeDefined();
    expect(undo).toBeDefined();
    expect(undo!.route!.stack.length).toBe(cancel!.route!.stack.length + 1);
  });
});

describe("TC-097: log chỉ có mã, không có dữ liệu cá nhân", () => {
  it("[booking.cancelUndo] và [booking.checkInUndo] chỉ có result / bookingId / eventId", async () => {
    const logs = spyLogs();
    const a = await mkD123(w);
    const cancel = await postCancel(w.QL.cookie, a.id, { reason: REASON });
    const eventId = cancel.body.data.undo.eventId as number;
    expect((await postUndoCancel(w.QL.cookie, a.id, { eventId })).status).toBe(200);
    expect((await postUndoCancel(w.QL.cookie, a.id, { eventId })).status).toBe(422);
    const b = await mkD123(w, { courtId: w.A2.id, startAt: plus(N0, 10 * 60_000), minutes: 60 });
    const checkIn = await postCheckIn(w.NV.cookie, b.id);
    const checkInEvent = checkIn.body.data.undo.eventId as number;
    expect((await postUndoCheckIn(w.NV.cookie, b.id, { eventId: checkInEvent })).status).toBe(200);

    const lines = allLogLines(logs);
    const mine = lines.filter(
      (l) => l.startsWith("[booking.cancelUndo]") || l.startsWith("[booking.checkInUndo]"),
    );
    expect(mine).toContain(`[booking.cancelUndo] result=ok bookingId=${a.id} eventId=${eventId}`);
    expect(mine).toContain(
      `[booking.cancelUndo] result=UNDO_NOT_AVAILABLE bookingId=${a.id} eventId=${eventId}`,
    );
    expect(mine).toContain(
      `[booking.checkInUndo] result=ok bookingId=${b.id} eventId=${checkInEvent}`,
    );
    const all = lines.join(" | ");
    expect(all).not.toContain(REASON);
    expect(all).not.toContain("Nguyễn Văn An");
    expect(all).not.toContain("0901234567");
    expect(all).not.toContain(w.KA.user.email);
    expect(all).not.toContain("access_token");
  });
});

describe("TC-100: lịch sử trạng thái không lộ cho khách / nhân viên", () => {
  it("GET /api/me/bookings và lịch nhân viên không có statusEvents, lý do huỷ, undo", async () => {
    const d = await mkD123(w, { startAt: vn("2026-12-07", "18:00") }); // hôm nay (VN)
    const cancel = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    await postUndoCancel(w.QL.cookie, d.id, { eventId: cancel.body.data.undo.eventId });
    const mine = await listMine(w.KA.cookie, { tab: "upcoming" });
    expect(mine.status).toBe(200);
    expect(mine.body.data.map((b: { id: number }) => b.id)).toContain(d.id);
    const schedule = await getSchedule(w.NV.cookie, w.A.slug);
    expect(schedule.status).toBe(200);
    expect(JSON.stringify(schedule.body)).toContain(`"id":${d.id}`);
    for (const body of [mine.body, schedule.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain("statusEvents");
      expect(text).not.toContain(REASON);
      expect(text).not.toContain("undo");
    }
  });
});

describe("TC-105, TC-106: múi giờ – so thời gian trên UTC, không phụ thuộc TZ máy chạy", () => {
  // Đơn 00:30 sáng giờ VN thứ Năm 10/12 (= 17:30Z Thứ Tư 09/12)
  it("TC-106: hoàn tác ngay TRƯỚC giờ bắt đầu → 200; ngay SAU giờ bắt đầu → 422", async () => {
    const start = vn("2026-12-10", "00:30");
    expect(start.toISOString()).toBe("2026-12-09T17:30:00.000Z");
    const a = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: start,
      minutes: 60,
      price: 100_000,
    });
    vi.setSystemTime(plus(start, -10_000));
    const eventA = (await postCancel(w.QL.cookie, a.id, { reason: REASON })).body.data.undo
      .eventId as number;
    vi.setSystemTime(plus(start, -1));
    expect((await postUndoCancel(w.QL.cookie, a.id, { eventId: eventA })).status).toBe(200);

    const b = await mkB({
      userId: w.KB.user.id,
      courtId: w.A2.id,
      startAt: start,
      minutes: 60,
      price: 100_000,
    });
    vi.setSystemTime(plus(start, -10_000));
    const eventB = (await postCancel(w.QL.cookie, b.id, { reason: REASON })).body.data.undo
      .eventId as number;
    vi.setSystemTime(plus(start, 5_000));
    const res = await postUndoCancel(w.QL.cookie, b.id, { eventId: eventB });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("UNDO_NOT_AVAILABLE");
  });

  it("TC-105: khách hoàn tác 30 000 / 30 001 ms cho kết quả như nhau ở mọi TZ", async () => {
    const d = await mkD123(w);
    const cancel = await cancelMine(w.KA.cookie, d.id);
    const eventId = cancel.body.data.undo.eventId as number;
    vi.setSystemTime(plus(N0, 30_001));
    expect((await postMeUndoCancel(w.KA.cookie, d.id, { eventId })).status).toBe(422);
    vi.setSystemTime(plus(N0, 30_000));
    expect((await postMeUndoCancel(w.KA.cookie, d.id, { eventId })).status).toBe(200);
  });
});

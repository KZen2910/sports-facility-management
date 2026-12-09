import { deleteBookings } from "../../../test/bookingCleanup";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { mkSeries } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { listMine } from "../../../test/meFixtures";
import {
  type MoveWorld,
  N0,
  getOptions,
  mkD123,
  moveBody,
  moveWorld,
  plus,
  postMove,
  postUndo,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { verifyCheckInCode } from "../check-in-codes/checkInCode";

// admin-calendar-dnd phía khách: TC-124, TC-125, TC-127 (Đơn của tôi, mã QR theo lịch mới).

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
type Mine = {
  id: number;
  startAt: string;
  court: { name: string };
  recurring: { index: number } | null;
  rescheduledFrom: { courtName: string; startAt: string; endAt: string } | null;
};
const mine = async (cookie: string): Promise<Mine[]> =>
  (await listMine(cookie, { tab: "upcoming" })).body.data as Mine[];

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
  await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-124: rescheduledFrom", () => {
  it("dời 1 lần → trỏ chỗ ban đầu; dời 2 lần → vẫn chỗ GỐC; hoàn tác về chỗ cũ → null; chưa dời → null", async () => {
    const d = await mkD123(w);
    expect((await mine(w.KA.cookie)).find((x) => x.id === d.id)?.rescheduledFrom).toBeNull();

    await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    let item = (await mine(w.KA.cookie)).find((x) => x.id === d.id);
    expect(item?.court.name).toBe("Sân 2");
    expect(item?.startAt).toBe("2026-12-10T11:00:00.000Z");
    expect(item?.rescheduledFrom).toEqual({
      courtName: "Sân 1",
      startAt: "2026-12-09T11:00:00.000Z",
      endAt: "2026-12-09T12:30:00.000Z",
    });

    vi.setSystemTime(plus(N0, 60_000));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: d.status },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    item = (await mine(w.KA.cookie)).find((x) => x.id === d.id);
    expect(item?.rescheduledFrom?.courtName).toBe("Sân 1");
    expect(item?.rescheduledFrom?.startAt).toBe("2026-12-09T11:00:00.000Z");

    // hoàn tác về chỗ cũ: dời + hoàn tác trên đơn khác
    const e = await mkD123(w, { startAt: vn("2026-12-08", "09:00") });
    vi.setSystemTime(N0);
    const m = await postMove(w.QL.cookie, e.id, moveBody(e, to(w.A2.id, "2026-12-08", "12:00")));
    expect((await postUndo(w.QL.cookie, e.id, { moveId: m.body.data.move.id })).status).toBe(200);
    expect((await mine(w.KA.cookie)).find((x) => x.id === e.id)?.rescheduledFrom).toBeNull();
  });

  it("TL-6: buổi 2/4 dời sang tuần khác vẫn 'Buổi 2/4'", async () => {
    const { ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-08",
      start: "18:00",
      weeks: 4,
    });
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: ids[1]! } });
    expect(
      (await postMove(w.QL.cookie, b.id, moveBody(b, to(w.A2.id, "2026-12-22", "18:00"), "300000")))
        .status,
    ).toBe(200);
    const item = (await mine(w.KA.cookie)).find((x) => x.id === b.id);
    expect(item?.recurring?.index).toBe(2);
  });
});

describe("TC-125: khách khác không thấy; không lộ lịch sử / người dời", () => {
  it("khách B không thấy đơn của A; response của khách không có actor / moves; API admin → 403", async () => {
    const d = await mkD123(w);
    await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect((await mine(w.KB.cookie)).some((x) => x.id === d.id)).toBe(false);
    const own = await listMine(w.KA.cookie, { tab: "upcoming" });
    const text = JSON.stringify(own.body);
    expect(text).not.toMatch(/"moves"|"actor"|actorId|Nguyễn Văn Quản/);
    expect(
      JSON.stringify((own.body.data as Mine[]).find((x) => x.id === d.id)?.rescheduledFrom),
    ).not.toMatch(/Price|price/);
    expect(
      (await request(app).get(`/api/admin/bookings/${d.id}`).set("Cookie", w.KA.cookie)).status,
    ).toBe(403);
    expect((await getOptions(w.KB.cookie, d.id, { date: "2026-12-10" })).status).toBe(403);
  });
});

describe("TC-127: mã QR ở Đơn của tôi theo lịch mới", () => {
  it("exp = endAt mới; hợp lệ ngày mới", async () => {
    const d = await mkD123(w);
    await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    const res = await request(app)
      .get(`/api/me/bookings/${d.id}/check-in-code`)
      .set("Cookie", w.KA.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.expiresAt).toBe("2026-12-10T12:30:00.000Z");
    expect(
      verifyCheckInCode(res.body.data.code, env.CHECKIN_QR_SECRET, vn("2026-12-10", "18:30")).ok,
    ).toBe(true);
  });
});

// TL-6 ở mọi màn hình liệt kê buổi: chuỗi 4 tuần Thứ Hai 18:00 từ 07/12 (hôm nay, N0 = 10:00 VN);
// buổi 2 (14/12) được Quản lý dời về HÔM NAY sang Sân 2 18:00. Không tính theo ngày gốc thì buổi này
// bị tính là "Buổi 1/4" (cùng ngày với buổi đầu).
describe("TC-193: 'Buổi k/n' theo ngày gốc ở danh sách admin, lịch nhân viên và chuỗi định kỳ", () => {
  const seedMovedSession = async () => {
    const { series, ids } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-07",
      start: "18:00",
      weeks: 4,
    });
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: ids[1]! } });
    const res = await postMove(
      w.QL.cookie,
      b.id,
      moveBody(b, to(w.A2.id, "2026-12-07", "18:00"), "300000"),
    );
    expect(res.status).toBe(200);
    return { series, ids, movedId: b.id };
  };

  it("/api/admin/bookings: buổi đã dời vẫn là Buổi 2/4", async () => {
    const { movedId } = await seedMovedSession();
    const res = await request(app)
      .get("/api/admin/bookings")
      .set("Cookie", w.QL.cookie)
      .query({ customerId: w.KA.user.id, from: "2026-12-07", to: "2026-12-07" });
    expect(res.status).toBe(200);
    const items = res.body.data as Array<{ id: number; recurring: { index: number } | null }>;
    expect(items.find((x) => x.id === movedId)?.recurring?.index).toBe(2);
    // buổi 1 (chưa dời) vẫn là 1
    expect(items.filter((x) => x.recurring?.index === 1)).toHaveLength(1);
  });

  it("/api/staff/venues/:slug/schedule: buổi đã dời vẫn là Buổi 2/4", async () => {
    const { movedId } = await seedMovedSession();
    const res = await request(app)
      .get(`/api/staff/venues/${w.A.slug}/schedule`)
      .set("Cookie", w.NV.cookie);
    expect(res.status).toBe(200);
    const bookings = (
      res.body.data.courts as Array<{
        bookings: Array<{ id: number; recurring: { index: number } | null }>;
      }>
    ).flatMap((c) => c.bookings);
    expect(bookings.find((x) => x.id === movedId)?.recurring?.index).toBe(2);
  });

  it("/api/me/recurring-bookings/:id: buổi đã dời giữ số buổi 2 và thứ tự", async () => {
    const { series, movedId } = await seedMovedSession();
    const res = await request(app)
      .get(`/api/me/recurring-bookings/${series.id}`)
      .set("Cookie", w.KA.cookie);
    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ id: number; index: number }>;
    expect(sessions.find((x) => x.id === movedId)?.index).toBe(2);
    expect(sessions.map((x) => x.index).sort()).toEqual([1, 2, 3, 4]);
  });
});

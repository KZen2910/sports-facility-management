import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { toDbDate } from "../../utils/time";
import {
  type AdminWorld,
  HOUR,
  MINUTE,
  N0,
  R12_DATES,
  T_SERIES,
  adminWorld,
  mkB,
  mkSeries,
  plus,
  postCancelSeries,
  rowOf,
  vn,
} from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { listMine } from "../../../test/meFixtures";
import { getSeries, postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor, createCourt, createVenue } from "../../../test/venueFixtures";

// admin-bookings POST /api/admin/recurring-bookings/:id/cancel (test-cases mục 4): TC-040..TC-044.

const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;
const NOTHING = {
  error: { code: "NOTHING_TO_CANCEL", message: "Chuỗi không còn buổi nào huỷ được" },
};
const SERIES_REASON = "Khách bỏ giữ sân dài hạn";
let w: AdminWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// R12 của một khách riêng (để tab "Đã huỷ" của khách chỉ có chuỗi này)
const freshR12 = async () => {
  const kb = await createCustomer({ name: "Đặng Minh Đức", phone: "0912345678" });
  const r = await mkSeries({
    userId: kb.user.id,
    courtId: w.A2.id,
    date: R12_DATES[0]!,
    start: "18:00",
    weeks: 8,
    statuses: [CANCELLED],
  });
  return { kb, ...r };
};

describe("TC-040, TC-044, TC-042(b): huỷ 6 buổi còn lại; khách thấy lý do", () => {
  it("200 cancelledCount 6; DB đúng; buổi cũ giữ nguyên; lần 2 → 422; khách thấy cancelledBy ADMIN", async () => {
    vi.setSystemTime(T_SERIES);
    const { kb, series, ids } = await freshR12();
    const first = await rowOf(ids[0]!);
    const second = await rowOf(ids[1]!);
    const res = await postCancelSeries(w.QL.cookie, series.id, {
      reason: SERIES_REASON,
      cancelledBy: "CUSTOMER",
      status: "CONFIRMED",
    });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      data: { recurringId: series.id, cancelledCount: 6 },
      meta: { serverTime: T_SERIES.toISOString() },
    });
    for (const id of ids.slice(2)) {
      expect(await rowOf(id)).toMatchObject({
        status: CANCELLED,
        cancelledAt: T_SERIES,
        cancelledBy: CancelActor.ADMIN,
        cancelledById: w.QL.user.id,
        cancelReason: SERIES_REASON,
      });
    }
    expect(await rowOf(ids[0]!)).toEqual(first);
    expect(first).toMatchObject({ cancelledBy: CancelActor.CUSTOMER, cancelReason: null });
    expect(await rowOf(ids[1]!)).toEqual(second);
    expect(second.status).toBe(CONFIRMED);
    expect(await prisma.recurringBooking.findUnique({ where: { id: series.id } })).not.toBeNull();

    // TC-042 (b): gửi lần 2
    const again = await postCancelSeries(w.QL.cookie, series.id, { reason: SERIES_REASON });
    expect(again.status).toBe(422);
    expect(again.body).toEqual(NOTHING);

    // TC-044: khách xem
    const cookie = await cookieFor(kb.user);
    const tab = await listMine(cookie, { tab: "cancelled" });
    expect(tab.status).toBe(200);
    const byId = new Map(
      (
        tab.body.data as Array<{ id: number; cancelledBy: string; cancelReason: string | null }>
      ).map((x) => [x.id, x]),
    );
    for (const id of ids.slice(2)) {
      expect(byId.get(id)).toMatchObject({ cancelledBy: "ADMIN", cancelReason: SERIES_REASON });
    }
    expect(byId.get(ids[0]!)).toMatchObject({ cancelledBy: "CUSTOMER", cancelReason: null });
    expect(JSON.stringify(tab.body)).not.toContain("Nguyễn Văn Quản");
    const view = await getSeries(cookie, series.id);
    expect(view.status).toBe(200);
    expect(view.body.data.cancellableCount).toBe(0);
    expect(view.body.data.status).toBe("ENDED");
  });
});

describe("TC-041: giữ CHECKED_IN, đã huỷ, đang diễn ra, startAt = now; huỷ PENDING", () => {
  it("cancelledCount 2, 4 buổi còn lại không đổi", async () => {
    const series = await prisma.recurringBooking.create({
      data: {
        userId: w.KB.user.id,
        courtId: w.B1.id,
        dayOfWeek: 1,
        startTime: "08:00",
        endTime: "09:30",
        startDate: toDbDate("2026-11-23"),
        weeks: 6,
      },
    });
    const mk = (startAt: Date, status: BookingStatus) =>
      mkB({ userId: w.KB.user.id, courtId: w.B1.id, startAt, status, recurringId: series.id });
    const running = await mk(plus(N0, -30 * MINUTE), CONFIRMED);
    const checked = await mk(plus(N0, 48 * HOUR), CHECKED_IN);
    const cancelled = await mk(plus(N0, 72 * HOUR), CANCELLED);
    const pending = await mk(plus(N0, 96 * HOUR), PENDING);
    const soon = await mk(plus(N0, HOUR), CONFIRMED);
    const atNow = await mk(N0, CONFIRMED);
    const keep = [running, checked, cancelled, atNow];
    const before = await Promise.all(keep.map((b) => rowOf(b.id)));
    const res = await postCancelSeries(w.QL.cookie, series.id, { reason: SERIES_REASON });
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(2);
    expect((await rowOf(pending.id)).status).toBe(CANCELLED);
    expect((await rowOf(soon.id)).status).toBe(CANCELLED);
    expect(await Promise.all(keep.map((b) => rowOf(b.id)))).toEqual(before);
  });
});

describe("TC-042: NOTHING_TO_CANCEL, 404, 400", () => {
  it("(a) mọi buổi đã qua / CHECKED_IN / huỷ → 422, không đổi", async () => {
    const { series, ids } = await mkSeries({
      userId: w.KB.user.id,
      courtId: w.B1.id,
      date: "2026-11-02",
      start: "18:00",
      weeks: 3,
      statuses: [CONFIRMED, CHECKED_IN, CANCELLED],
    });
    // Buổi 3 (16/11) đã huỷ; thêm một buổi tương lai CHECKED_IN để đủ loại
    await mkB({
      userId: w.KB.user.id,
      courtId: w.B1.id,
      startAt: plus(N0, 48 * HOUR),
      status: CHECKED_IN,
      recurringId: series.id,
    });
    const before = await Promise.all(ids.map((id) => rowOf(id)));
    const res = await postCancelSeries(w.QL.cookie, series.id, { reason: SERIES_REASON });
    expect(res.status).toBe(422);
    expect(res.body).toEqual(NOTHING);
    expect(await Promise.all(ids.map((id) => rowOf(id)))).toEqual(before);
  });

  it("(c) không tồn tại → 404 'Không tìm thấy chuỗi định kỳ'; (d) id sai → 400", async () => {
    const c = await postCancelSeries(w.QL.cookie, 2147483647, { reason: SERIES_REASON });
    expect(c.status).toBe(404);
    expect(c.body).toEqual({
      error: { code: "NOT_FOUND", message: "Không tìm thấy chuỗi định kỳ" },
    });
    const d = await postCancelSeries(w.QL.cookie, "abc", { reason: SERIES_REASON });
    expect(d.status).toBe(400);
  });

  it("(e) lý do 4 ký tự với chuỗi hợp lệ, (f) lý do sai + chuỗi không tồn tại → 400 (validate trước)", async () => {
    vi.setSystemTime(T_SERIES);
    const { series, ids } = await freshR12();
    const before = await Promise.all(ids.map((id) => rowOf(id)));
    for (const id of [series.id, 2147483647]) {
      const res = await postCancelSeries(w.QL.cookie, id, { reason: "abcd" });
      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([
        { field: "reason", message: "Lý do huỷ cần từ 5 đến 300 ký tự" },
      ]);
    }
    expect(await Promise.all(ids.map((id) => rowOf(id)))).toEqual(before);
  });
});

describe("TC-043: hạn mức 3 chuỗi trả lại (TL-15)", () => {
  // 3 chuỗi đang hoạt động ở 3 cụm khác nhau + một cụm mới để đặt chuỗi thứ 4
  const setup = async (firstStart: { date: string; start: string }) => {
    const ka = await createCustomer();
    const extra = await createVenue({ openTime: "06:00", closeTime: "23:00" });
    const extraCourt = await createCourt(extra.id, w.pickleball.id, { name: "Sân 1" });
    const s1 = await mkSeries({
      userId: ka.user.id,
      courtId: w.A1.id,
      date: firstStart.date,
      start: firstStart.start,
      weeks: 4,
    });
    for (const courtId of [w.B1.id, w.N1.id]) {
      await mkSeries({ userId: ka.user.id, courtId, date: "2026-11-25", start: "18:00", weeks: 4 });
    }
    const newSeries = seriesBody(extraCourt.id, "2026-11-30", "08:00", 60, 2);
    return { ka, s1, newSeries };
  };

  it("(a) huỷ hết buổi tương lai của chuỗi 1 → khách đặt chuỗi mới 201", async () => {
    const { ka, s1, newSeries } = await setup({ date: "2026-11-24", start: "18:00" });
    const blocked = await postRecurring(await cookieFor(ka.user), newSeries);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe("RECURRING_LIMIT_REACHED");
    const res = await postCancelSeries(w.QL.cookie, s1.series.id, { reason: SERIES_REASON });
    expect(res.body.data.cancelledCount).toBe(4);
    expect((await postRecurring(await cookieFor(ka.user), newSeries)).status).toBe(201);
  });

  it("(b) chuỗi 1 có buổi đang diễn ra → vẫn 422 tới khi buổi đó kết thúc, rồi 201", async () => {
    // Buổi 23/11 08:00–09:30 đang diễn ra lúc N0 (09:00)
    const { ka, s1, newSeries } = await setup({ date: "2026-11-16", start: "08:00" });
    const res = await postCancelSeries(w.QL.cookie, s1.series.id, { reason: SERIES_REASON });
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(2); // 30/11, 07/12
    const still = await postRecurring(await cookieFor(ka.user), newSeries);
    expect(still.status).toBe(422);
    expect(still.body.error.code).toBe("RECURRING_LIMIT_REACHED");
    vi.setSystemTime(vn("2026-11-23", "09:30"));
    expect((await postRecurring(await cookieFor(ka.user), newSeries)).status).toBe(201);
  });
});

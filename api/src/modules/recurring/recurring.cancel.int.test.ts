import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import {
  NOW,
  cancelSeries,
  createRecurringRow,
  getSeries,
  postRecurring,
  s8,
  seriesBody,
  vn,
} from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// recurring TC-060..TC-066, TC-070..TC-073: huỷ cả chuỗi (design 2.7) và huỷ một buổi trong chuỗi
// (API của my-account, không đổi). Cần MySQL test.

const NOTHING = {
  code: "NOTHING_TO_CANCEL",
  message: "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)",
};
const MON_20 = vn("2026-11-23", "20:00");

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const s8Series = async () => {
  const ka = await createCustomer();
  const a = await clusterA();
  const res = await postRecurring(ka.cookie, s8(a.s1.id));
  expect(res.status).toBe(201);
  return {
    ka,
    a,
    id: res.body.data.id as number,
    sessionIds: (res.body.data.sessions as { id: number }[]).map((s) => s.id),
  };
};

// Trạng thái DB của các buổi (để kiểm "chuỗi không đổi")
const snapshot = (recurringId: number) =>
  prisma.booking.findMany({
    where: { recurringId },
    orderBy: { id: "asc" },
    select: { id: true, status: true, cancelledAt: true, cancelledBy: true, updatedAt: true },
  });

// Đổi "bây giờ" và ký lại cookie (phiên 7 ngày)
const at = async (when: Date, user: { id: number; role: Role }) => {
  vi.setSystemTime(when);
  return await cookieFor(user);
};

describe("8. Huỷ cả chuỗi", () => {
  it("TC-060: 20:00 23/11 → huỷ 6 buổi, giữ buổi 24/11 (22 giờ) và buổi đã qua; cancelled_by CUSTOMER; body bị bỏ", async () => {
    const { ka, id, sessionIds } = await s8Series();
    const kb = await createCustomer();
    const seriesBefore = await prisma.recurringBooking.findUniqueOrThrow({ where: { id } });
    const cookie = await at(MON_20, ka.user);
    const res = await cancelSeries(cookie, id, { userId: kb.user.id, cancelledBy: "ADMIN" });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.meta).toEqual({ serverTime: MON_20.toISOString(), cancelledCount: 6 });
    const statuses = res.body.data.sessions.map((s: { status: string }) => s.status);
    expect(statuses).toEqual(["CONFIRMED", "CONFIRMED", ...Array(6).fill("CANCELLED")]);
    expect(res.body.data).toMatchObject({
      status: "ACTIVE",
      cancellableCount: 0,
      totalPrice: "900000",
    });

    const rows = await snapshot(id);
    for (const r of rows.filter((x) => sessionIds.slice(2).includes(x.id))) {
      expect(r).toMatchObject({
        status: BookingStatus.CANCELLED,
        cancelledAt: MON_20,
        cancelledBy: CancelActor.CUSTOMER,
      });
    }
    for (const r of rows.filter((x) => sessionIds.slice(0, 2).includes(x.id))) {
      expect(r).toMatchObject({
        status: BookingStatus.CONFIRMED,
        cancelledAt: null,
        cancelledBy: null,
      });
    }
    expect(await prisma.recurringBooking.findUniqueOrThrow({ where: { id } })).toEqual(
      seriesBefore,
    );
  });

  it.each([
    ["17:59:59.999", 7],
    ["18:00:00.000", 7],
    ["18:00:00.001", 6],
  ])(
    "TC-061: biên 24 giờ – now %s Thứ Hai 23/11 → cancelledCount %d (khớp cancellable của G)",
    async (time, n) => {
      const { ka, id } = await s8Series();
      const cookie = await at(vn("2026-11-23", time), ka.user);
      const view = await getSeries(cookie, id);
      expect(view.body.data.cancellableCount).toBe(n);
      const res = await cancelSeries(cookie, id);
      expect(res.status).toBe(200);
      expect(res.body.meta.cancelledCount).toBe(n);
    },
  );

  it("TC-062: giữ CHECKED_IN, buổi đã huỷ giữ cancelled_at cũ, PENDING huỷ được", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    const { CHECKED_IN, CANCELLED, PENDING, CONFIRMED } = BookingStatus;
    const { series, ids } = await createRecurringRow({
      userId: ka.user.id,
      courtId: a.s1.id,
      date: "2026-11-20",
      start: "18:00",
      weeks: 5,
      statuses: [CHECKED_IN, CANCELLED, PENDING, CONFIRMED, CONFIRMED],
    });
    await prisma.booking.update({
      where: { id: ids[1]! },
      data: { cancelledBy: CancelActor.CUSTOMER },
    });
    const res = await cancelSeries(ka.cookie, series.id);
    expect(res.status).toBe(200);
    expect(res.body.meta.cancelledCount).toBe(3);
    const rows = await snapshot(series.id);
    expect(rows.map((r) => r.status)).toEqual([
      CHECKED_IN,
      CANCELLED,
      CANCELLED,
      CANCELLED,
      CANCELLED,
    ]);
    expect(rows[1]?.cancelledAt?.toISOString()).toBe("2026-11-10T03:00:00.000Z");
  });

  it("TC-063: (a) chỉ còn buổi trong 24 giờ / đã qua / CHECKED_IN, (b) huỷ hết, (c) đã kết thúc, (d) gửi lần 2 → 422, không đổi", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    const { CHECKED_IN, CONFIRMED, CANCELLED } = BookingStatus;
    // (a) buổi 1 đã qua (08/11), buổi 2 hôm nay đang chờ nhưng còn < 24 giờ (16/11 10:00), buổi 3 CHECKED_IN
    const sa = await createRecurringRow({
      userId: ka.user.id,
      courtId: a.s1.id,
      date: "2026-11-09",
      start: "10:00",
      weeks: 3,
      statuses: [CONFIRMED, CONFIRMED, CHECKED_IN],
    });
    await prisma.booking.update({
      where: { id: sa.ids[1]! },
      data: { startAt: vn("2026-11-16", "10:00"), endAt: vn("2026-11-16", "11:30") },
    });
    const sb = await createRecurringRow({
      userId: ka.user.id,
      courtId: a.s2.id,
      date: "2026-11-24",
      start: "18:00",
      weeks: 2,
      statuses: [CANCELLED, CANCELLED],
    });
    const sc = await createRecurringRow({
      userId: ka.user.id,
      courtId: a.s2.id,
      date: "2026-10-27",
      start: "18:00",
      weeks: 2,
    });
    for (const s of [sa, sb, sc]) {
      const before = await snapshot(s.series.id);
      const res = await cancelSeries(ka.cookie, s.series.id);
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual(NOTHING);
      expect(await snapshot(s.series.id)).toEqual(before);
    }
    // (d)
    const { ka: kd, id } = await s8Series();
    const cookie = await at(MON_20, kd.user);
    expect((await cancelSeries(cookie, id)).status).toBe(200);
    const before = await snapshot(id);
    const again = await cancelSeries(cookie, id);
    expect(again.status).toBe(422);
    expect(again.body.error).toEqual(NOTHING);
    expect(await snapshot(id)).toEqual(before);
  });

  it("TC-064: chuỗi của KB → 404 giống hệt id không tồn tại, chuỗi KB không đổi; NV, QL 403; 401; id sai 400; NV + abc 403", async () => {
    const { id } = await s8Series();
    const kb = await createCustomer();
    const before = await snapshot(id);
    const other = await cancelSeries(kb.cookie, id);
    const missing = await cancelSeries(kb.cookie, 2147483647);
    expect(other.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(other.body).toEqual({
      error: { code: "NOT_FOUND", message: "Không tìm thấy chuỗi định kỳ" },
    });
    expect(await snapshot(id)).toEqual(before);

    const nv = await createCustomer({ role: Role.STAFF });
    const ql = await createCustomer({ role: Role.ADMIN });
    for (const c of [nv.cookie, ql.cookie]) {
      const res = await cancelSeries(c, id);
      expect(res.status).toBe(403);
      expect(res.get("Cache-Control")).toBe("no-store");
    }
    expect((await cancelSeries(undefined, id)).status).toBe(401);
    for (const bad of ["abc", "0", "1.5"]) {
      expect((await cancelSeries(kb.cookie, bad)).status).toBe(400);
    }
    expect((await cancelSeries(nv.cookie, "abc")).status).toBe(403);
    expect(await snapshot(id)).toEqual(before);
  });

  it("TC-065: sân / cụm ngừng hoạt động sau khi đặt → huỷ vẫn 200", async () => {
    const { ka, a, id } = await s8Series();
    await prisma.court.update({ where: { id: a.s1.id }, data: { isActive: false } });
    const res = await cancelSeries(ka.cookie, id);
    expect(res.status).toBe(200);
    expect(res.body.meta.cancelledCount).toBe(8);

    const b = await s8Series();
    await prisma.venue.update({ where: { id: b.a.venue.id }, data: { isActive: false } });
    const res2 = await cancelSeries(b.ka.cookie, b.id);
    expect(res2.status).toBe(200);
    expect(res2.body.data.venue.isActive).toBe(false);
    expect(res2.body.data.sessions.every((s: { status: string }) => s.status === "CANCELLED")).toBe(
      true,
    );
  });

  it("TC-066: sau huỷ chuỗi, khung trống lại; KB đặt chuỗi đúng 6 buổi vừa huỷ → 201; buổi giữ lại vẫn chặn KC", async () => {
    const { ka, a, id } = await s8Series();
    const cookie = await at(MON_20, ka.user);
    expect((await cancelSeries(cookie, id)).status).toBe(200);
    // 08/12 nằm ngoài 14 ngày của 23/11 → xem lưới ngày 01/12 (buổi 3, cũng vừa huỷ)
    const grid = await request(app)
      .get(`/api/venues/${a.venue.slug}/availability`)
      .query({ date: "2026-12-01" });
    expect(grid.status).toBe(200);
    const court = grid.body.data.courts.find((c: { id: number }) => c.id === a.s1.id);
    for (const start of ["18:00", "18:30", "19:00"]) {
      expect(court.cells.find((c: { start: string }) => c.start === start).status).toBe(
        "AVAILABLE",
      );
    }
    const kb = await createCustomer();
    const r = await postRecurring(kb.cookie, seriesBody(a.s1.id, "2026-12-01", "18:00", 90, 6));
    expect(r.status).toBe(201);
    const kc = await createCustomer();
    const single = await postBookingBody(
      kc.cookie,
      bookingBody(a.s1.id, "2026-11-24", "18:00", 90),
    );
    expect(single.status).toBe(409);
    expect(single.body.error.code).toBe("BOOKING_CONFLICT");
  });
});

describe("9. Huỷ một buổi trong chuỗi (API my-account)", () => {
  it("TC-070: huỷ buổi 6 → chỉ buổi đó CANCELLED; chuỗi vẫn ACTIVE, cancellableCount 7, 3150000", async () => {
    const { ka, id, sessionIds } = await s8Series();
    const seriesBefore = await prisma.recurringBooking.findUniqueOrThrow({ where: { id } });
    const res = await cancelMine(ka.cookie, sessionIds[5]!);
    expect(res.status).toBe(200);
    const rows = await snapshot(id);
    expect(rows.filter((r) => r.status === BookingStatus.CANCELLED).map((r) => r.id)).toEqual([
      sessionIds[5],
    ]);
    expect(rows.find((r) => r.id === sessionIds[5])?.cancelledBy).toBe(CancelActor.CUSTOMER);
    const view = await getSeries(ka.cookie, id);
    expect(view.body.data).toMatchObject({
      status: "ACTIVE",
      cancellableCount: 7,
      totalPrice: "3150000",
    });
    expect(await prisma.recurringBooking.findUniqueOrThrow({ where: { id } })).toEqual(
      seriesBefore,
    );
  });

  it("TC-071: buổi còn 22 giờ → 422 CANCEL_DEADLINE_PASSED, không đổi", async () => {
    const { ka, id, sessionIds } = await s8Series();
    const cookie = await at(MON_20, ka.user);
    const before = await snapshot(id);
    const res = await cancelMine(cookie, sessionIds[1]!);
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: "CANCEL_DEADLINE_PASSED",
      message: "Chỉ huỷ được trước giờ chơi 24 giờ",
    });
    expect(await snapshot(id)).toEqual(before);
  });

  it("TC-072: buổi đã huỷ không đặt lại vào chuỗi – đơn mới là đơn một lần", async () => {
    const { ka, a, id, sessionIds } = await s8Series();
    expect((await cancelMine(ka.cookie, sessionIds[5]!)).status).toBe(200);
    const cookie = await at(vn("2026-12-13", "18:00"), ka.user);
    const res = await postBookingBody(cookie, bookingBody(a.s1.id, "2026-12-22", "18:00", 90));
    expect(res.status).toBe(201);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.recurringId).toBeNull();
    const list = await listMine(cookie, { tab: "upcoming" });
    const item = list.body.data.find((x: { id: number }) => x.id === res.body.data.id);
    expect(item.recurring).toBeNull();
    expect(await prisma.booking.count({ where: { recurringId: id } })).toBe(8);
  });

  it("TC-073: huỷ buổi của chuỗi KB → 404 'Không tìm thấy đơn', buổi không đổi", async () => {
    const { id, sessionIds } = await s8Series();
    const ka = await createCustomer();
    const before = await snapshot(id);
    const res = await cancelMine(ka.cookie, sessionIds[3]!);
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "NOT_FOUND", message: "Không tìm thấy đơn" });
    expect(await snapshot(id)).toEqual(before);
  });
});

// admin-bookings TC-091 (TL-8): khách huỷ chuỗi kèm body lý do → bị bỏ; buổi bị huỷ không có lý do /
// người huỷ; câu NOTHING_TO_CANCEL của khách giữ phần "24 giờ".
describe("admin-bookings TC-091: khách huỷ chuỗi không ghi lý do / người huỷ", () => {
  it("cancel_reason, cancelled_by_id NULL; lần 2 → câu cũ kèm 24 giờ", async () => {
    const { ka, id } = await s8Series();
    const res = await cancelSeries(ka.cookie, id, { reason: "abcdef", cancelledById: 1 });
    expect(res.status).toBe(200);
    const rows = await prisma.booking.findMany({
      where: { recurringId: id, status: BookingStatus.CANCELLED },
      select: { cancelledBy: true, cancelReason: true, cancelledById: true },
    });
    expect(rows.length).toBe(res.body.meta.cancelledCount);
    for (const r of rows) {
      expect(r).toEqual({
        cancelledBy: CancelActor.CUSTOMER,
        cancelReason: null,
        cancelledById: null,
      });
    }
    const again = await cancelSeries(ka.cookie, id, { reason: "abcdef" });
    expect(again.status).toBe(422);
    expect(again.body.error).toEqual(NOTHING);
  });
});

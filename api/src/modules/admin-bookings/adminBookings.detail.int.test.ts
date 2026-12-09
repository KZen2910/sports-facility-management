import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  DETAIL_KEYS,
  HOUR,
  N0,
  REASON,
  T_SERIES,
  adminWorld,
  getDetail,
  mkD123,
  mkR12,
  mkSeries,
  plus,
  vn,
} from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-bookings GET /api/admin/bookings/:id (test-cases mục 2): TC-020..TC-025.

const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;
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

describe("TC-020: đơn đang xác nhận", () => {
  it("200, tập khoá đúng design 2.4, email có mặt, không id người, no-store", async () => {
    const d = await mkD123(w);
    const res = await getDetail(w.QL.cookie, d.id);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(DETAIL_KEYS);
    expect(res.body.data).toEqual({
      id: d.id,
      date: "2026-11-28",
      startAt: "2026-11-28T11:00:00.000Z",
      endAt: "2026-11-28T12:30:00.000Z",
      startTime: "18:00",
      endTime: "19:30",
      status: "CONFIRMED",
      totalPrice: "450000",
      createdAt: "2026-11-20T03:15:00.000Z",
      venue: { id: w.A.id, slug: w.A.slug, name: w.A.name, isActive: true },
      court: { id: w.A1.id, name: "Sân 1", isActive: true },
      sport: { id: w.pickleball.id, name: w.pickleball.name },
      customer: {
        name: "Nguyễn Văn An",
        phone: "0901234567",
        email: w.KA.user.email,
        contactMasked: false,
      },
      recurring: null,
      checkedInAt: null,
      checkedInBy: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      cancelledByUser: null,
      cancellable: true,
      movable: true, // admin-calendar-dnd 2.9
      moves: [],
      statusEvents: [],
    });
    expect(res.body.meta).toEqual({ serverTime: N0.toISOString() });
    const text = JSON.stringify(res.body);
    for (const word of [
      "cancelledById",
      "checkedInById",
      "userId",
      "passwordHash",
      "tokenVersion",
    ]) {
      expect(text).not.toContain(word);
    }
  });
});

describe("TC-021, TC-022: lịch sử đã check-in / đã huỷ, id mồ côi", () => {
  it("(a) check-in bởi NV; (b) huỷ bởi QL; (c) khách tự huỷ; (d) ADMIN huỷ cũ không lý do", async () => {
    const a = await mkD123(w, {
      status: CHECKED_IN,
      checkedInAt: new Date("2026-11-28T10:52:00.000Z"),
      checkedInById: w.NV.user.id,
    });
    const b = await mkD123(w, {
      status: CANCELLED,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: w.QL.user.id,
      cancelReason: REASON,
    });
    const c = await mkD123(w, { status: CANCELLED, cancelledBy: CancelActor.CUSTOMER });
    const d = await mkD123(w, { status: CANCELLED, cancelledBy: CancelActor.ADMIN });

    const ra = (await getDetail(w.QL.cookie, a.id)).body.data;
    expect(ra).toMatchObject({
      checkedInAt: "2026-11-28T10:52:00.000Z",
      checkedInBy: { name: "Trần Thị B" },
      cancellable: false,
    });
    expect(Object.keys(ra.checkedInBy)).toEqual(["name"]);
    const rb = (await getDetail(w.QL.cookie, b.id)).body.data;
    expect(rb).toMatchObject({
      cancelledBy: "ADMIN",
      cancelReason: REASON,
      cancelledByUser: { name: "Nguyễn Văn Quản" },
      cancellable: false,
    });
    expect(Object.keys(rb.cancelledByUser)).toEqual(["name"]);
    expect((await getDetail(w.QL.cookie, c.id)).body.data).toMatchObject({
      cancelledBy: "CUSTOMER",
      cancelReason: null,
      cancelledByUser: null,
    });
    expect((await getDetail(w.QL.cookie, d.id)).body.data).toMatchObject({
      cancelledBy: "ADMIN",
      cancelReason: null,
      cancelledByUser: null,
    });
  });

  it("TC-022: id mồ côi → null; cùng một QL ở cả hai chỗ → tên đúng cả hai", async () => {
    const orphanCheck = await mkD123(w, { status: CHECKED_IN, checkedInById: 2147483647 });
    const orphanCancel = await mkD123(w, {
      status: CANCELLED,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: 2147483646,
      cancelReason: REASON,
    });
    const both = await mkD123(w, {
      status: CANCELLED,
      checkedInAt: new Date("2026-11-28T10:52:00.000Z"),
      checkedInById: w.QL.user.id,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: w.QL.user.id,
      cancelReason: REASON,
    });
    const r1 = await getDetail(w.QL.cookie, orphanCheck.id);
    expect(r1.status).toBe(200);
    expect(r1.body.data.checkedInAt).not.toBeNull();
    expect(r1.body.data.checkedInBy).toBeNull();
    const r2 = await getDetail(w.QL.cookie, orphanCancel.id);
    expect(r2.status).toBe(200);
    expect(r2.body.data.cancelledByUser).toBeNull();
    const r3 = (await getDetail(w.QL.cookie, both.id)).body.data;
    expect(r3.checkedInBy).toEqual({ name: "Nguyễn Văn Quản" });
    expect(r3.cancelledByUser).toEqual({ name: "Nguyễn Văn Quản" });
  });
});

describe("TC-023: khối chuỗi + số buổi huỷ được (Q-QA-07)", () => {
  it("buổi 01/12, buổi đã huỷ, buổi đã qua cùng cancellableCount 6; 18:00 → 5; hết buổi → 0", async () => {
    vi.setSystemTime(T_SERIES);
    const r12 = await mkR12(w);
    const block = {
      id: r12.series.id,
      weeks: 8,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      cancellableCount: 6,
      cancellableFrom: "2026-11-24",
      cancellableTo: "2026-12-29",
    };
    const s4 = (await getDetail(w.QL.cookie, r12.ids[3]!)).body.data;
    expect(s4.recurring).toEqual({ ...block, index: 4 });
    const s1 = (await getDetail(w.QL.cookie, r12.ids[0]!)).body.data;
    expect(s1.cancellable).toBe(false);
    expect(s1.recurring).toEqual({ ...block, index: 1 });
    const s2 = (await getDetail(w.QL.cookie, r12.ids[1]!)).body.data;
    expect(s2.cancellable).toBe(false);
    expect(s2.recurring).toEqual({ ...block, index: 2 });

    vi.setSystemTime(vn("2026-11-24", "18:00"));
    const later = (await getDetail(w.QL.cookie, r12.ids[3]!)).body.data;
    expect(later.recurring).toMatchObject({
      cancellableCount: 5,
      cancellableFrom: "2026-12-01",
      cancellableTo: "2026-12-29",
    });

    const done = await mkSeries({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      date: "2026-11-03",
      start: "18:00",
      weeks: 2,
      statuses: [CONFIRMED, CANCELLED],
    });
    const rd = (await getDetail(w.QL.cookie, done.ids[0]!)).body.data;
    expect(rd.recurring).toMatchObject({
      cancellableCount: 0,
      cancellableFrom: null,
      cancellableTo: null,
    });
  });
});

describe("TC-024: cancellable biên mili giây, không áp 24 giờ", () => {
  it("startAt − 1 ms true; = startAt false; PENDING true; CHECKED_IN, CANCELLED false; còn 9 giờ true", async () => {
    const d = await mkD123(w);
    const start = new Date("2026-11-28T11:00:00.000Z");
    vi.setSystemTime(plus(start, -1));
    expect((await getDetail(w.QL.cookie, d.id)).body.data.cancellable).toBe(true);
    vi.setSystemTime(start);
    expect((await getDetail(w.QL.cookie, d.id)).body.data.cancellable).toBe(false);
    vi.setSystemTime(plus(start, -9 * HOUR));
    expect((await getDetail(w.QL.cookie, d.id)).body.data.cancellable).toBe(true);
    vi.setSystemTime(N0);
    const p = await mkD123(w, { status: PENDING });
    expect((await getDetail(w.QL.cookie, p.id)).body.data.cancellable).toBe(true);
    const ci = await mkD123(w, { status: CHECKED_IN });
    expect((await getDetail(w.QL.cookie, ci.id)).body.data.cancellable).toBe(false);
    const cc = await mkD123(w, { status: CANCELLED });
    expect((await getDetail(w.QL.cookie, cc.id)).body.data.cancellable).toBe(false);
  });
});

describe("TC-025: id sai dạng → 400; không tồn tại → 404", () => {
  it.each(["abc", "0", "-1", "1.5", "2147483648"])(":id = %s → 400", async (id) => {
    const res = await getDetail(w.QL.cookie, id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });
  it("2147483647 → 404 NOT_FOUND 'Không tìm thấy đơn'", async () => {
    const res = await getDetail(w.QL.cookie, 2147483647);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Không tìm thấy đơn" } });
    expect(res.get("Cache-Control")).toBe("no-store");
  });
});

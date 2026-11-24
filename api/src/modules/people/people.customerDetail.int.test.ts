import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ITEM_KEYS } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  CD,
  MINUTE,
  MISSING_ID,
  N0,
  type PeopleWorld,
  mkB,
  mkKB6,
  mkSeries,
  peopleWorld,
  person,
  plus,
  vn,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, uid } from "../../../test/venueFixtures";
import { countActiveSeries } from "./people.customer.service";

// people GET /api/admin/customers/:id (test-cases mục 7): TC-050..TC-054.

let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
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

const DETAIL_KEYS = [
  "contactMasked",
  "createdAt",
  "email",
  "id",
  "isActive",
  "name",
  "phone",
  "recentBookings",
  "stats",
];

describe("people TC-050..TC-054", () => {
  it("people TC-050: KB6 + 2 huỷ + chuỗi R2 huỷ hết → số liệu đủ, 5 đơn gần nhất mọi trạng thái", async () => {
    const kb = await person(Role.CUSTOMER, `KB50 ${uid()}`, { phone: "0987000111" });
    const kb6 = await mkKB6(w, kb.user.id);
    await mkB({
      userId: kb.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-12-20", "08:00"),
      status: BookingStatus.CANCELLED,
    });
    await mkB({
      userId: kb.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-12-21", "08:00"),
      status: BookingStatus.CANCELLED,
    });
    await mkSeries({
      userId: kb.user.id,
      courtId: w.B1.id,
      date: "2026-12-02",
      start: "09:00",
      weeks: 2,
      statuses: [BookingStatus.CANCELLED, BookingStatus.CANCELLED],
    });
    const res = await CD(w.QL.cookie, kb.user.id);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(DETAIL_KEYS);
    expect(res.body.meta).toEqual({ serverTime: N0.toISOString() });
    expect(res.body.data.stats).toEqual({
      bookedCount: 10,
      upcomingCount: 6,
      pastCount: 4,
      cancelledCount: 5,
      activeSeriesCount: 1,
      lastPlayedAt: null,
    });
    const recent = res.body.data.recentBookings as Array<{
      id: number;
      startAt: string;
      status: string;
      totalPrice: string;
    }>;
    expect(recent).toHaveLength(5);
    expect(Object.keys(recent[0]!).sort()).toEqual([...ITEM_KEYS].sort());
    const all = await prisma.booking.findMany({
      where: { userId: kb.user.id },
      orderBy: [{ startAt: "desc" }, { id: "desc" }],
      take: 5,
    });
    expect(recent.map((r) => r.id)).toEqual(all.map((b) => b.id));
    expect(recent.some((r) => r.status === "CANCELLED")).toBe(true);
    expect(recent[0]!.totalPrice).toBe("450000");
    expect(kb6.upcomingIds).toHaveLength(6);
    const json = JSON.stringify(res.body);
    expect(json).not.toContain("passwordHash");
    expect(json).not.toContain("tokenVersion");
  });

  it("people TC-051: khách 0 đơn → số liệu 0, recentBookings [], phone null", async () => {
    const res = await CD(w.QL.cookie, w.KP.user.id);
    expect(res.body.data).toMatchObject({
      phone: null,
      recentBookings: [],
      stats: {
        bookedCount: 0,
        upcomingCount: 0,
        pastCount: 0,
        cancelledCount: 0,
        activeSeriesCount: 0,
        lastPlayedAt: null,
      },
    });
  });

  it("people TC-052: nhân viên / Quản lý / không tồn tại → 404 cùng body; sai dạng → 400", async () => {
    for (const id of [w.NV1.user.id, w.QL.user.id, MISSING_ID]) {
      const res = await CD(w.QL.cookie, id);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: "CUSTOMER_NOT_FOUND", message: "Không tìm thấy khách hàng" },
      });
    }
    for (const id of ["abc", "0", "1.5", "2147483648"]) {
      expect((await CD(w.QL.cookie, id)).status).toBe(400);
    }
  });

  it("people TC-053: activeSeriesCount cùng định nghĩa ADR-0010", async () => {
    const k = await person(Role.CUSTOMER, `K53 ${uid()}`);
    const { CONFIRMED, CANCELLED } = BookingStatus;
    await mkSeries({
      userId: k.user.id,
      courtId: w.A1.id,
      date: "2026-12-01",
      start: "06:00",
      weeks: 2,
    });
    // chuỗi 2: buổi đang diễn ra (end > now) + buổi đã qua
    const s2 = await mkSeries({
      userId: k.user.id,
      courtId: w.A2.id,
      date: "2026-11-17",
      start: "08:30",
      weeks: 2,
      statuses: [CONFIRMED, CONFIRMED],
    });
    await prisma.booking.update({
      where: { id: s2.ids[1]! },
      data: { startAt: plus(N0, -30 * MINUTE), endAt: plus(N0, 60 * MINUTE) },
    });
    await mkSeries({
      userId: k.user.id,
      courtId: w.B1.id,
      date: "2026-11-03",
      start: "06:00",
      weeks: 2,
    });
    await mkSeries({
      userId: k.user.id,
      courtId: w.B1.id,
      date: "2026-12-03",
      start: "06:00",
      weeks: 2,
      statuses: [CANCELLED, CANCELLED],
    });
    const res = await CD(w.QL.cookie, k.user.id);
    expect(res.body.data.stats.activeSeriesCount).toBe(2);
    // Cùng điều kiện với assertSeriesLimits của recurring (đếm trực tiếp như recurring.service)
    const recurringCount = await prisma.recurringBooking.count({
      where: {
        userId: k.user.id,
        bookings: {
          some: {
            status: { in: [BookingStatus.PENDING, CONFIRMED, BookingStatus.CHECKED_IN] },
            endAt: { gt: N0 },
          },
        },
      },
    });
    expect(recurringCount).toBe(2);
    expect(await countActiveSeries(k.user.id, N0)).toBe(2);
  });

  it("people TC-054: khách đang ngừng vẫn xem được", async () => {
    await mkB({ userId: w.KN.user.id, courtId: w.A1.id, startAt: vn("2026-11-20", "08:00") });
    const res = await CD(w.QL.cookie, w.KN.user.id);
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
    expect(res.body.data.stats.bookedCount).toBe(1);
  });
});

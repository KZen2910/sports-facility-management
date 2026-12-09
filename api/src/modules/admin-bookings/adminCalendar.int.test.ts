import type request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  N0,
  adminWorld,
  getCalendar,
  mkB,
  vn,
} from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { ITEM_KEYS as STAFF_ITEM_KEYS } from "../../../test/staffFixtures";
import { cleanupVenueData, createCourt, createVenue } from "../../../test/venueFixtures";

// admin-bookings GET /api/admin/calendar (test-cases mục 5): TC-050..TC-056.

const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;
type Court = {
  id: number;
  name: string;
  isActive: boolean;
  bookings: Array<{ id: number; [k: string]: unknown }>;
};
const courtsOf = (res: request.Response) => res.body.data.courts as Court[];
const bookingIdsOf = (res: request.Response) =>
  courtsOf(res).flatMap((c) => c.bookings.map((b) => b.id));
const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as Array<{ field: string; message: string }>;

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

describe("TC-050: tuần 23/11 cụm A", () => {
  it("weekStart, days, venue, courts (A1, A2, A3 ngừng có đơn; không A4), summary Decimal, item như staff", async () => {
    const mk = (courtId: number, day: string, time: string, status: BookingStatus, price: number) =>
      mkB({ userId: w.KA.user.id, courtId, startAt: vn(day, time), status, price });
    await mk(w.A1.id, "2026-11-24", "08:00", CONFIRMED, 450_000);
    await mk(w.A1.id, "2026-11-25", "08:00", CONFIRMED, 300_000);
    await mk(w.A1.id, "2026-11-26", "08:00", PENDING, 200_000);
    await mk(w.A1.id, "2026-11-27", "08:00", CHECKED_IN, 250_000);
    await mk(w.A1.id, "2026-11-24", "08:00", CANCELLED, 999_000);
    await mk(w.A1.id, "2026-11-28", "08:00", CANCELLED, 999_000);
    await mk(w.A3.id, "2026-11-29", "08:00", CONFIRMED, 100_000);

    const res = await getCalendar(w.QL.cookie, { venueId: w.A.id });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    const data = res.body.data;
    expect(data.weekStart).toBe("2026-11-23");
    expect(data.days).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
    expect(data.venue).toEqual({
      id: w.A.id,
      slug: w.A.slug,
      name: w.A.name,
      isActive: true,
      openTime: "06:00",
      closeTime: "23:00",
    });
    expect(data.slotMinutes).toBe(30);
    expect(courtsOf(res).map((c) => [c.name, c.isActive])).toEqual([
      ["Sân 1", true],
      ["Sân 2", true],
      ["Sân 3", false],
    ]);
    const statuses = courtsOf(res).flatMap((c) => c.bookings.map((b) => b["status"]));
    expect(statuses).not.toContain("CANCELLED");
    expect(data.summary).toEqual({ total: 5, checkedIn: 1, totalAmount: "1300000" });
    for (const c of courtsOf(res)) {
      for (const b of c.bookings)
        expect(Object.keys(b).sort()).toEqual([...STAFF_ITEM_KEYS, "canMove", "moved"].sort());
    }
    expect(JSON.stringify(res.body)).not.toContain(w.KA.user.email);
    expect(res.body.meta).toEqual({ serverTime: N0.toISOString() });
  });
});

describe("TC-051: week → Thứ Hai; thiếu week theo now", () => {
  it.each([
    ["2026-11-23", "2026-11-23"],
    ["2026-11-26", "2026-11-23"],
    ["2026-11-29", "2026-11-23"],
    ["2026-11-30", "2026-11-30"],
    ["2020-01-01", "2019-12-30"],
    ["2035-06-15", "2035-06-11"],
    ["2000-01-01", "1999-12-27"],
    ["2099-12-31", "2099-12-28"],
  ])("week=%s → weekStart %s", async (week, start) => {
    const res = await getCalendar(w.QL.cookie, { venueId: w.B.id, week });
    expect(res.status).toBe(200);
    expect(res.body.data.weekStart).toBe(start);
  });

  it("thiếu week: 23:59:59.999 CN 29/11 → 2026-11-23; 00:00 T2 30/11 → 2026-11-30", async () => {
    vi.setSystemTime(vn("2026-11-29", "23:59:59.999"));
    expect((await getCalendar(w.QL.cookie, { venueId: w.B.id })).body.data.weekStart).toBe(
      "2026-11-23",
    );
    vi.setSystemTime(vn("2026-11-30", "00:00"));
    expect((await getCalendar(w.QL.cookie, { venueId: w.B.id })).body.data.weekStart).toBe(
      "2026-11-30",
    );
  });
});

describe("TC-052: biên tuần VN, mọi TZ", () => {
  it.each(["UTC", "America/New_York"])("TZ=%s", async (tz) => {
    const before = process.env["TZ"];
    process.env["TZ"] = tz;
    try {
      const venue = await createVenue({ openTime: "00:00", closeTime: "24:00" });
      const court = await createCourt(venue.id, w.badminton.id, { name: "Sân 1" });
      const mk = (startAt: Date, minutes: number) =>
        mkB({ userId: w.KA.user.id, courtId: court.id, startAt, minutes });
      const a = await mk(vn("2026-11-23", "00:00"), 60);
      const b = await mk(vn("2026-11-29", "23:00"), 60);
      // (c) bắt đầu 23:59:59.999 VN Chủ Nhật, kết thúc đúng 24:00 (đơn không vượt nửa đêm, ADR-0004)
      const c = await mkB({
        userId: w.KA.user.id,
        courtId: court.id,
        startAt: new Date("2026-11-29T16:59:59.999Z"),
        endAt: vn("2026-11-30", "00:00"),
      });
      const d = await mk(vn("2026-11-30", "00:00"), 60);
      const e = await mk(vn("2026-11-22", "23:30"), 30);
      const res = await getCalendar(w.QL.cookie, { venueId: venue.id, week: "2026-11-23" });
      expect(res.status).toBe(200);
      const ids = bookingIdsOf(res);
      expect(ids).toEqual(expect.arrayContaining([a.id, b.id, c.id]));
      expect(ids).not.toContain(d.id);
      expect(ids).not.toContain(e.id);
      const item = courtsOf(res)[0]!.bookings.find((x) => x.id === b.id);
      expect(item?.["endTime"]).toBe("24:00");
      expect(res.body.data.gridEnd).toBe("24:00");
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });
});

describe("TC-053: cụm ngừng, không sân, không đơn, không tồn tại", () => {
  it("X 200 isActive false có đơn; E courts []; B bookings []; không tồn tại 404", async () => {
    const x1 = await mkB({
      userId: w.KA.user.id,
      courtId: w.X1.id,
      startAt: vn("2026-11-28", "08:00"),
    });
    const rx = await getCalendar(w.QL.cookie, { venueId: w.X.id });
    expect(rx.status).toBe(200);
    expect(rx.body.data.venue.isActive).toBe(false);
    expect(bookingIdsOf(rx)).toContain(x1.id);

    const re = await getCalendar(w.QL.cookie, { venueId: w.E.id });
    expect(re.status).toBe(200);
    expect(re.body.data.courts).toEqual([]);
    expect(re.body.data.summary).toEqual({ total: 0, checkedIn: 0, totalAmount: "0" });

    const rb = await getCalendar(w.QL.cookie, { venueId: w.B.id, week: "2027-03-01" });
    expect(courtsOf(rb).map((c) => c.id)).toEqual([w.B1.id]);
    expect(courtsOf(rb)[0]!.bookings).toEqual([]);

    const none = await getCalendar(w.QL.cookie, { venueId: 2147483647 });
    expect(none.status).toBe(404);
    expect(none.body).toEqual({
      error: { code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" },
    });
  });
});

describe("TC-054, TC-055: 400", () => {
  it.each([
    [{}, "venueId"],
    [{ venueId: "abc" }, "venueId"],
    [{ venueId: "0" }, "venueId"],
    [{ venueId: ["1", "2"] }, "venueId"],
    [{ venueId: "1", week: "2026-11-31" }, "week"],
    [{ venueId: "1", week: "23/11/2026" }, "week"],
    [{ venueId: "1", week: "2026-1-5" }, "week"],
    [{ venueId: "1", week: "" }, "week"],
    [{ venueId: "1", week: "0001-01-01" }, "week"],
    [{ venueId: "1", week: "1970-01-01" }, "week"],
    [{ venueId: "1", week: "1999-12-31" }, "week"],
    [{ venueId: "1", week: "2100-01-01" }, "week"],
    [{ venueId: "1", week: "9999-12-31" }, "week"],
  ])("%j → 400 trường %s", async (q, field) => {
    const res = await getCalendar(w.QL.cookie, q);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(detailsOf(res).map((d) => d.field)).toEqual([field]);
    if (field === "week") expect(detailsOf(res)[0]?.message).toBe("Ngày không hợp lệ");
  });
});

describe("TC-056: lưới mở rộng cho đơn ngoài giờ", () => {
  it("05:00 Thứ Ba và 23:00–24:00 Thứ Sáu → gridStart 05:00, gridEnd 24:00; open/close không đổi", async () => {
    const venue = await createVenue({ openTime: "06:00", closeTime: "23:00" });
    const court = await createCourt(venue.id, w.pickleball.id, { name: "Sân 1" });
    await mkB({
      userId: w.KA.user.id,
      courtId: court.id,
      startAt: vn("2026-11-24", "05:00"),
      minutes: 60,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: court.id,
      startAt: vn("2026-11-27", "23:00"),
      minutes: 60,
    });
    const res = await getCalendar(w.QL.cookie, { venueId: venue.id });
    expect(res.body.data).toMatchObject({ gridStart: "05:00", gridEnd: "24:00" });
    expect(res.body.data.venue).toMatchObject({ openTime: "06:00", closeTime: "23:00" });
  });
});

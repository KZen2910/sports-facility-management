import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { toDbDate } from "../../utils/time";
import { drainNotifications, ensureTestDatabase } from "../../../test/db";
import {
  ITEM_KEYS,
  N0,
  TODAY,
  TOMORROW,
  YESTERDAY,
  type StaffWorld,
  assign,
  getSchedule,
  mkD101,
  mkStaffBooking,
  staffWorld,
  unassign,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// staff-schedule TC-010..TC-021: GET /api/staff/venues/:slug/schedule (design 2.3).

let w: StaffWorld;
let courtIds: number[];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await staffWorld();
  courtIds = [w.A1, w.A2, w.A3, w.A4, w.B1, w.C1, w.D1, w.X1, w.Y1, w.Y2, w.E1].map((c) => c.id);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

// Mỗi ca dựng đơn riêng; giữ đơn mặc định của X
afterEach(async () => {
  await drainNotifications(); // email TC-105: việc email nền xong trước khi xoá đơn
  await deleteBookings({
    where: { courtId: { in: courtIds }, id: { not: w.xBooking.id } },
  });
  await prisma.recurringBooking.deleteMany({ where: { courtId: { in: courtIds } } });
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

type Item = { id: number; [k: string]: unknown };
type CourtBody = { id: number; name: string; isActive: boolean; bookings: Item[] };
const courtOf = (body: { data: { courts: CourtBody[] } }, id: number) =>
  body.data.courts.find((c) => c.id === id);
const allItems = (body: { data: { courts: CourtBody[] } }) =>
  body.data.courts.flatMap((c) => c.bookings);

describe("TC-010: thành công (AC-01.1, AC-03.1, BR-04)", () => {
  it("đúng hình dạng response và item D101", async () => {
    const d = await mkD101(w);
    const res = await getSchedule(w.NV.cookie, w.A.slug);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const { data, meta } = res.body;
    expect(meta).toEqual({ serverTime: "2026-11-19T10:45:00.000Z" });
    expect(data.date).toBe("2026-11-19");
    expect(data.venue).toEqual({
      id: w.A.id,
      slug: w.A.slug,
      name: w.A.name,
      isActive: true,
      openTime: "06:00",
      closeTime: "23:00",
    });
    expect(data.slotMinutes).toBe(30);
    expect(data.gridStart).toBe("06:00");
    expect(data.gridEnd).toBe("23:00");
    expect(data.summary).toEqual({ total: 1, checkedIn: 0 });
    // A3, A4 ngừng không đơn → ẩn; A1, A2 theo byCourtOrder
    expect(data.courts.map((c: CourtBody) => c.id)).toEqual([w.A1.id, w.A2.id]);
    expect(Object.keys(data.courts[0]).sort()).toEqual([
      "bookings",
      "id",
      "isActive",
      "name",
      "sport",
    ]);
    expect(data.courts[0].sport).toEqual({ id: w.pickleball.id, name: w.pickleball.name });
    expect(courtOf(res.body, w.A1.id)?.bookings).toEqual([
      {
        id: d.id,
        startAt: "2026-11-19T11:00:00.000Z",
        endAt: "2026-11-19T12:30:00.000Z",
        startTime: "18:00",
        endTime: "19:30",
        status: "CONFIRMED",
        totalPrice: "270000",
        customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
        recurring: null,
        checkIn: { opensAt: "2026-11-19T10:30:00.000Z", closesAt: "2026-11-19T12:30:00.000Z" },
        checkedInAt: null,
        checkedInBy: null,
      },
    ]);
  });
});

describe("TC-011: không lộ dữ liệu khách (so tập khoá)", () => {
  it("mọi item đúng tập khoá; không email, userId, recurringId, cancelledAt…", async () => {
    await mkD101(w);
    const series = await prisma.recurringBooking.create({
      data: {
        userId: w.KA.user.id,
        courtId: w.A2.id,
        dayOfWeek: 4,
        startTime: "18:00",
        endTime: "19:30",
        startDate: toDbDate(TODAY),
        weeks: 4,
      },
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn(TODAY, "18:00"),
      recurringId: series.id,
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "08:00"),
      status: BookingStatus.CHECKED_IN,
      checkedInById: w.NV.user.id,
    });
    const res = await getSchedule(w.NV.cookie, w.A.slug);
    const items = allItems(res.body);
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);
      expect(Object.keys(item["customer"] as object).sort()).toEqual([
        "contactMasked",
        "name",
        "phone",
      ]);
      if (item["recurring"]) {
        expect(Object.keys(item["recurring"] as object).sort()).toEqual(["index", "weeks"]);
      }
      if (item["checkedInBy"]) {
        expect(Object.keys(item["checkedInBy"] as object).sort()).toEqual(["name"]);
      }
    }
    const json = JSON.stringify(res.body);
    expect(json).not.toContain(w.KA.user.email);
    for (const k of [
      '"userId"',
      '"recurringId"',
      '"cancelledAt"',
      '"cancelledBy"',
      '"passwordHash"',
      '"checkedInById"',
      '"email"',
    ]) {
      expect(json).not.toContain(k);
    }
  });
});

describe("TC-012, TC-013: cụm không được gán = không tồn tại; Quản lý mọi cụm", () => {
  it("4 ca 404 VENUE_NOT_FOUND, body C và không tồn tại giống hệt", async () => {
    await mkStaffBooking({ userId: w.KA.user.id, courtId: w.C1.id, startAt: vn(TODAY, "18:00") });
    const c = await getSchedule(w.NV.cookie, w.C.slug);
    const missing = await getSchedule(w.NV.cookie, "khong-ton-tai-qa");
    const nv0 = await getSchedule(w.NV0.cookie, w.A.slug);
    const nv2 = await getSchedule(w.NV2.cookie, w.B.slug);
    for (const r of [c, missing, nv0, nv2]) {
      expect(r.status).toBe(404);
      expect(r.body).toEqual({
        error: { code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" },
      });
      expect(r.headers["cache-control"]).toBe("no-store");
    }
    expect(c.body).toEqual(missing.body);
    expect(JSON.stringify(c.body)).not.toContain(w.C.name);
  });

  it("QL xem được C và A (giống NV thấy)", async () => {
    await mkD101(w);
    await mkStaffBooking({ userId: w.KA.user.id, courtId: w.C1.id, startAt: vn(TODAY, "18:00") });
    const c = await getSchedule(w.QL.cookie, w.C.slug);
    expect(c.status).toBe(200);
    expect(allItems(c.body)).toHaveLength(1);
    const ql = await getSchedule(w.QL.cookie, w.A.slug);
    const nv = await getSchedule(w.NV.cookie, w.A.slug);
    expect(ql.status).toBe(200);
    expect(ql.body).toEqual(nv.body);
  });
});

describe("TC-014: 401 / 403 / 400, vai trò trước validate", () => {
  it("401 × 2; khách 403 (kể cả slug sai); slug sai → 400", async () => {
    expect((await getSchedule(undefined, w.A.slug)).status).toBe(401);
    expect((await getSchedule("access_token=x.y.z", w.A.slug)).status).toBe(401);
    const ka = await getSchedule(w.KA.cookie, w.A.slug);
    expect(ka.status).toBe(403);
    expect((await getSchedule(w.KA.cookie, "AB")).status).toBe(403);
    for (const slug of ["ab", "UPPER-CASE", "a_b", "-abc", "a".repeat(101), "%20abc"]) {
      const r = await getSchedule(w.NV.cookie, slug);
      expect(r.status, slug).toBe(400);
      expect(r.body.error.code).toBe("BAD_REQUEST");
      expect(r.headers["cache-control"]).toBe("no-store");
    }
  });
});

describe("TC-015: 'hôm nay' theo giờ VN, biên nửa đêm, mọi TZ", () => {
  it.each(["UTC", "America/New_York"])("TZ=%s", async (tz) => {
    const before = process.env["TZ"];
    process.env["TZ"] = tz;
    try {
      const a = await mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.D1.id,
        startAt: vn(TODAY, "00:00"),
        minutes: 60,
      });
      const b = await mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.D1.id,
        startAt: vn(TODAY, "23:30"),
        minutes: 30,
      });
      const c = await mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.D1.id,
        startAt: vn(YESTERDAY, "23:30"),
        minutes: 30,
      });
      await mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.D1.id,
        startAt: vn(TOMORROW, "00:00"),
        minutes: 60,
      });
      for (const now of ["2026-11-18T17:00:00.000Z", "2026-11-19T16:59:59.999Z"]) {
        vi.setSystemTime(new Date(now));
        const res = await getSchedule(w.NV.cookie, w.D.slug);
        expect(res.body.data.date).toBe("2026-11-19");
        const items = allItems(res.body);
        expect(items.map((i) => i.id)).toEqual([a.id, b.id]);
        expect(items[0]?.["startTime"]).toBe("00:00");
        expect(items[1]?.["endTime"]).toBe("24:00");
        expect(res.body.data.gridStart).toBe("00:00");
        expect(res.body.data.gridEnd).toBe("24:00");
      }
      vi.setSystemTime(new Date("2026-11-18T16:59:59.999Z"));
      const prev = await getSchedule(w.NV.cookie, w.D.slug);
      expect(prev.body.data.date).toBe("2026-11-18");
      expect(allItems(prev.body).map((i) => i.id)).toEqual([c.id]);
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });
});

describe("TC-016: trạng thái và tóm tắt x/y", () => {
  it("B: 5 item (không CANCELLED), summary {5, 2}, sắp theo startAt", async () => {
    const mk = (time: string, status: BookingStatus) =>
      mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.B1.id,
        startAt: vn(TODAY, time),
        minutes: 60,
        status,
      });
    const { CONFIRMED, PENDING, CHECKED_IN, CANCELLED } = BookingStatus;
    const r20 = await mk("20:00", CONFIRMED);
    const r08 = await mk("08:00", CHECKED_IN);
    const r10 = await mk("10:00", PENDING);
    const r18 = await mk("18:00", CONFIRMED);
    await mk("18:00", CANCELLED); // trùng giờ đơn CONFIRMED
    await mk("14:00", CANCELLED);
    const r09 = await mk("09:00", CHECKED_IN);
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "08:00"),
      status: CHECKED_IN,
    });
    const res = await getSchedule(w.NV.cookie, w.B.slug);
    const items = allItems(res.body);
    expect(items.map((i) => i.id)).toEqual([r08.id, r09.id, r10.id, r18.id, r20.id]);
    expect(items.some((i) => i["status"] === CANCELLED)).toBe(false);
    expect(res.body.data.summary).toEqual({ total: 5, checkedIn: 2 });
  });
});

describe("TC-017: lưới mở rộng cho đơn ngoài giờ mở cửa [Q9]", () => {
  it("B 06–22 có đơn 05:00 và 22:00–23:30 → 05:00–23:30; không đơn ngoài giờ → 06–22", async () => {
    let res = await getSchedule(w.NV.cookie, w.B.slug);
    expect([res.body.data.gridStart, res.body.data.gridEnd]).toEqual(["06:00", "22:00"]);
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: vn(TODAY, "05:00"),
      minutes: 60,
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: vn(TODAY, "22:00"),
      minutes: 90,
    });
    res = await getSchedule(w.NV.cookie, w.B.slug);
    expect([res.body.data.gridStart, res.body.data.gridEnd]).toEqual(["05:00", "23:30"]);
    expect(res.body.data.venue.openTime).toBe("06:00");
    expect(res.body.data.venue.closeTime).toBe("22:00");
  });
});

describe("TC-018: Định kỳ k/n [Q16]", () => {
  it("buổi hôm nay = 3/8 theo ngày (buổi 1 đã huỷ); đơn lẻ recurring null", async () => {
    const series = await prisma.recurringBooking.create({
      data: {
        userId: w.KA.user.id,
        courtId: w.A2.id,
        dayOfWeek: 4,
        startTime: "18:00",
        endTime: "19:30",
        startDate: toDbDate("2026-11-05"),
        weeks: 8,
      },
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-05", "18:00"),
      recurringId: series.id,
      status: BookingStatus.CANCELLED,
    });
    const today = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn(TODAY, "18:00"),
      recurringId: series.id,
    });
    const d = await mkD101(w);
    const res = await getSchedule(w.NV.cookie, w.A.slug);
    const items = allItems(res.body);
    expect(items.find((i) => i.id === today.id)?.["recurring"]).toEqual({ index: 3, weeks: 8 });
    expect(items.find((i) => i.id === d.id)?.["recurring"]).toBeNull();
  });
});

describe("TC-019: SĐT rỗng, người check-in (TL-3, TL-9)", () => {
  it("phone null; checkedInBy NV2 / QL; id mồ côi → null", async () => {
    const kp = await mkStaffBooking({
      userId: w.KP.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "08:00"),
    });
    const byNv2 = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn(TODAY, "18:00"),
      status: BookingStatus.CHECKED_IN,
      checkedInAt: vn(TODAY, "17:52"),
      checkedInById: w.NV2.user.id,
    });
    const byQl = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn(TODAY, "18:00"),
      status: BookingStatus.CHECKED_IN,
      checkedInById: w.QL.user.id,
    });
    const orphan = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn(TODAY, "10:00"),
      status: BookingStatus.CHECKED_IN,
      checkedInAt: vn(TODAY, "09:55"),
      checkedInById: 2_147_483_647,
    });
    const res = await getSchedule(w.NV.cookie, w.A.slug);
    expect(res.status).toBe(200);
    const byId = new Map(allItems(res.body).map((i) => [i.id, i]));
    expect(byId.get(kp.id)?.["customer"]).toEqual({
      name: "Khách không số",
      phone: null,
      contactMasked: false,
    });
    expect(byId.get(byNv2.id)?.["checkedInAt"]).toBe("2026-11-19T10:52:00.000Z");
    // T3: chỉ tên, không id tài khoản
    expect(byId.get(byNv2.id)?.["checkedInBy"]).toEqual({ name: "Nhân viên QA 2" });
    expect(byId.get(byQl.id)?.["checkedInBy"]).toEqual({ name: "Quản lý QA" });
    expect(byId.get(orphan.id)?.["checkedInAt"]).toBe("2026-11-19T02:55:00.000Z");
    expect(byId.get(orphan.id)?.["checkedInBy"]).toBeNull();
    expect(res.body.data.summary).toEqual({ total: 4, checkedIn: 3 });
  });
});

describe("TC-020: sân / cụm ngừng, cụm không có sân (BR-10, TL-6, TL-8)", () => {
  it("A: có A3 (ngừng, có đơn), không A4; X 200; Y 200 lưới trống; E courts []", async () => {
    const a3 = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A3.id,
      startAt: vn(TODAY, "18:00"),
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A4.id,
      startAt: vn(TODAY, "18:00"),
      status: BookingStatus.CANCELLED,
    });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A4.id,
      startAt: vn(TOMORROW, "18:00"),
    });
    const a = await getSchedule(w.NV.cookie, w.A.slug);
    expect(a.body.data.courts.map((c: CourtBody) => c.id)).toEqual([w.A1.id, w.A2.id, w.A3.id]);
    expect(courtOf(a.body, w.A3.id)?.isActive).toBe(false);
    expect(courtOf(a.body, w.A3.id)?.bookings.map((b) => b.id)).toEqual([a3.id]);

    const x = await getSchedule(w.NV.cookie, w.X.slug);
    expect(x.status).toBe(200);
    expect(x.body.data.venue.isActive).toBe(false);
    expect(allItems(x.body).map((i) => i.id)).toEqual([w.xBooking.id]);

    const y = await getSchedule(w.NV.cookie, w.Y.slug);
    expect(y.status).toBe(200);
    expect(y.body.data.courts.map((c: CourtBody) => c.id)).toEqual([w.Y1.id]);
    expect(y.body.data.courts[0].bookings).toEqual([]);
    expect(y.body.data.summary).toEqual({ total: 0, checkedIn: 0 });

    const e = await getSchedule(w.NV.cookie, w.E.slug);
    expect(e.status).toBe(200);
    expect(e.body.data.courts).toEqual([]);
    expect(e.body.data.summary).toEqual({ total: 0, checkedIn: 0 });
  });
});

describe("TC-021: quyền đọc DB mỗi request (AC-02.5)", () => {
  it("200 → gỡ → 404 → gán lại → 200", async () => {
    expect((await getSchedule(w.NV.cookie, w.A.slug)).status).toBe(200);
    await unassign(w.NV.user.id, w.A.id);
    try {
      const r = await getSchedule(w.NV.cookie, w.A.slug);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("VENUE_NOT_FOUND");
    } finally {
      await assign(w.NV.user.id, w.A.id);
    }
    expect((await getSchedule(w.NV.cookie, w.A.slug)).status).toBe(200);
  });
});

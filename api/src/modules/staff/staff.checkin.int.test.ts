import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { toDbDate } from "../../utils/time";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import { cancelSeries } from "../../../test/recurringFixtures";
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
  postCheckIn,
  staffRowOf,
  staffWorld,
  unassign,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// staff-schedule TC-030..TC-040, TC-045..TC-047: POST /api/staff/bookings/:id/check-in (design 2.4).

let w: StaffWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await staffWorld();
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

const at = (iso: string) => vi.setSystemTime(new Date(iso));
const unchanged = async (id: number, before: Awaited<ReturnType<typeof staffRowOf>>) =>
  expect(await staffRowOf(id)).toEqual(before);

describe("TC-030: thành công lúc 17:45 (AC-04.1, BR-07)", () => {
  it("200, item đúng, DB ghi người gọi (body bị bỏ qua), đơn khác không đổi", async () => {
    const d = await mkD101(w);
    const other = await mkD101(w, { startAt: vn(TODAY, "20:00") });
    const otherBefore = await staffRowOf(other.id);
    const before = await getSchedule(w.NV.cookie, w.A.slug);

    const res = await postCheckIn(w.NV.cookie, d.id, {
      checkedInById: w.KA.user.id,
      status: "CANCELLED",
      checkedInAt: "2020-01-01T00:00:00Z",
    });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    // ux-power 2.6: chỉ THÊM `undo` (tương thích ngược)
    expect(Object.keys(res.body.data).sort()).toEqual([...ITEM_KEYS, "undo"].sort());
    expect(res.body.data).toMatchObject({
      id: d.id,
      status: "CHECKED_IN",
      checkedInAt: "2026-11-19T10:45:00.000Z",
      checkedInBy: { name: "Nhân viên QA" },
      customer: { name: "Nguyễn Văn An", phone: "0901234567" },
    });
    // T3: toMatchObject chỉ so một phần → kiểm chặt không có `id` người check-in
    expect(res.body.data.checkedInBy).toEqual({ name: "Nhân viên QA" });
    expect(res.body.meta).toEqual({ serverTime: "2026-11-19T10:45:00.000Z" });

    const row = await staffRowOf(d.id);
    expect(row.status).toBe(BookingStatus.CHECKED_IN);
    expect(row.checkedInAt).toEqual(N0);
    expect(row.checkedInById).toBe(w.NV.user.id);
    expect(row.cancelledAt).toBeNull();
    await unchanged(other.id, otherBefore);

    const after = await getSchedule(w.NV.cookie, w.A.slug);
    expect(after.body.data.summary.checkedIn).toBe(before.body.data.summary.checkedIn + 1);
  });
});

describe("TC-031: khách tới muộn 18:40 (AC-04.2)", () => {
  it("200", async () => {
    const d = await mkD101(w);
    at("2026-11-19T11:40:00.000Z");
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(200);
    expect(res.body.data.checkedInAt).toBe("2026-11-19T11:40:00.000Z");
  });
});

describe("TC-032: biên cửa sổ tới mili giây (BR-05)", () => {
  it.each([
    ["17:29:59.999", "2026-11-19T10:29:59.999Z", 422, "CHECK_IN_TOO_EARLY"],
    ["17:30:00.000", "2026-11-19T10:30:00.000Z", 200, undefined],
    ["19:29:59.999", "2026-11-19T12:29:59.999Z", 200, undefined],
    ["19:30:00.000", "2026-11-19T12:30:00.000Z", 422, "CHECK_IN_TOO_LATE"],
  ])("%s", async (_label, now, status, code) => {
    const d = await mkD101(w);
    const before = await staffRowOf(d.id);
    at(now);
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(status);
    if (code === "CHECK_IN_TOO_EARLY") {
      expect(res.body.error).toEqual({
        code,
        message: "Chưa tới giờ check-in",
        details: { opensAt: "2026-11-19T10:30:00.000Z" },
      });
    }
    if (code === "CHECK_IN_TOO_LATE") {
      expect(res.body.error).toEqual({ code, message: "Đơn đã kết thúc, không thể check-in" });
    }
    if (code) await unchanged(d.id, before);
  });
});

describe("TC-033: từng mã lỗi (AC-05.1..AC-05.3, BR-08)", () => {
  it.each([
    [
      "CHECKED_IN",
      { status: BookingStatus.CHECKED_IN },
      409,
      "BOOKING_ALREADY_CHECKED_IN",
      "Đơn này đã được check-in",
    ],
    [
      "CANCELLED",
      { status: BookingStatus.CANCELLED },
      409,
      "BOOKING_ALREADY_CANCELLED",
      "Đơn này đã bị huỷ",
    ],
    [
      "PENDING",
      { status: BookingStatus.PENDING },
      422,
      "BOOKING_NOT_CHECKINABLE",
      "Đơn này chưa thể check-in",
    ],
    [
      "ngày mai",
      { startAt: vn(TOMORROW, "18:00") },
      422,
      "CHECK_IN_TOO_EARLY",
      "Chưa tới giờ check-in",
    ],
    [
      "hôm nay đã qua 08:00–09:00",
      { startAt: vn(TODAY, "08:00"), minutes: 60 },
      422,
      "CHECK_IN_TOO_LATE",
      "Đơn đã kết thúc, không thể check-in",
    ],
    [
      "hôm qua",
      { startAt: vn(YESTERDAY, "18:00") },
      422,
      "CHECK_IN_TOO_LATE",
      "Đơn đã kết thúc, không thể check-in",
    ],
  ] as const)("%s", async (_label, over, status, code, message) => {
    const d = await mkD101(w, {
      ...over,
      checkedInById:
        "status" in over && over.status === BookingStatus.CHECKED_IN ? w.NV2.user.id : null,
    });
    const before = await staffRowOf(d.id);
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(res.body.error.message).toBe(message);
    if (code === "CHECK_IN_TOO_EARLY") {
      expect(res.body.error.details).toEqual({ opensAt: "2026-11-20T10:30:00.000Z" });
    }
    await unchanged(d.id, before);
  });

  it("17:20 → TOO_EARLY với opensAt 17:30", async () => {
    const d = await mkD101(w);
    at("2026-11-19T10:20:00.000Z");
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual({ opensAt: "2026-11-19T10:30:00.000Z" });
  });
});

describe("TC-034: thứ tự kiểm tra khi 2 điều kiện sai cùng lúc", () => {
  it("(a) 403 trước 400; (b) 400; (c)(d)(e) 404 trước trạng thái", async () => {
    expect((await postCheckIn(w.KA.cookie, "abc")).status).toBe(403);
    expect((await postCheckIn(w.NV.cookie, "abc")).status).toBe(400);
    const cOk = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const cCancelled = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
      status: BookingStatus.CANCELLED,
    });
    for (const id of [cOk.id, cCancelled.id, 2_147_483_647]) {
      const r = await postCheckIn(w.NV.cookie, id);
      expect(r.status).toBe(404);
      expect(r.body.error).toEqual({ code: "NOT_FOUND", message: "Không tìm thấy đơn" });
    }
  });

  it.each([
    [
      "(f) CHECKED_IN + đã kết thúc",
      BookingStatus.CHECKED_IN,
      "2026-11-19T12:30:00.000Z",
      "BOOKING_ALREADY_CHECKED_IN",
    ],
    [
      "(g) CANCELLED + chưa mở",
      BookingStatus.CANCELLED,
      "2026-11-19T10:00:00.000Z",
      "BOOKING_ALREADY_CANCELLED",
    ],
    [
      "(h) PENDING + chưa mở",
      BookingStatus.PENDING,
      "2026-11-19T10:00:00.000Z",
      "BOOKING_NOT_CHECKINABLE",
    ],
    [
      "(i) PENDING + đã kết thúc",
      BookingStatus.PENDING,
      "2026-11-19T13:00:00.000Z",
      "BOOKING_NOT_CHECKINABLE",
    ],
  ])("%s", async (_label, status, now, code) => {
    const d = await mkD101(w, { status });
    const before = await staffRowOf(d.id);
    at(now);
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.body.error.code).toBe(code);
    await unchanged(d.id, before);
  });

  it("(j) CHECKED_IN của ngày mai → 409", async () => {
    const d = await mkD101(w, { status: BookingStatus.CHECKED_IN, startAt: vn(TOMORROW, "18:00") });
    const res = await postCheckIn(w.NV.cookie, d.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BOOKING_ALREADY_CHECKED_IN");
  });
});

describe("TC-035: đơn cụm không được gán = không tồn tại (AC-05.5)", () => {
  it("4 ca 404 giống hệt; đơn không đổi", async () => {
    const c = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const b = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const d = await mkD101(w);
    const snap = await Promise.all([c, b, d].map((x) => staffRowOf(x.id)));
    const rc = await postCheckIn(w.NV.cookie, c.id);
    const rMissing = await postCheckIn(w.NV.cookie, 2_147_483_647);
    const rNv0 = await postCheckIn(w.NV0.cookie, d.id);
    const rNv2 = await postCheckIn(w.NV2.cookie, b.id);
    for (const r of [rc, rMissing, rNv0, rNv2]) {
      expect(r.status).toBe(404);
      expect(r.body).toEqual({ error: { code: "NOT_FOUND", message: "Không tìm thấy đơn" } });
    }
    expect(rc.body).toEqual(rMissing.body);
    await unchanged(c.id, snap[0]!);
    await unchanged(b.id, snap[1]!);
    await unchanged(d.id, snap[2]!);
  });
});

describe("TC-036: :id sai dạng → 400", () => {
  it.each(["abc", "0", "-1", "1.5", "1e3", "2147483648", "%201"])("%s", async (id) => {
    const r = await postCheckIn(w.NV.cookie, id);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("BAD_REQUEST");
    expect(r.body.error.details[0].message).toBe("Mã không hợp lệ");
  });
});

describe("TC-037: 401 / 403 kể cả chủ đơn (AC-05.6)", () => {
  it("401 × 2, 403 × 2, đơn không đổi, no-store", async () => {
    const d = await mkD101(w);
    const before = await staffRowOf(d.id);
    const rs = [
      await postCheckIn(undefined, d.id),
      await postCheckIn("access_token=a.b.c", d.id),
      await postCheckIn(w.KA.cookie, d.id),
      await postCheckIn(w.KB.cookie, d.id),
    ];
    expect(rs.map((r) => r.status)).toEqual([401, 401, 403, 403]);
    for (const r of rs) expect(r.headers["cache-control"]).toBe("no-store");
    await unchanged(d.id, before);
  });
});

describe("TC-038, TC-039: Quản lý mọi cụm; sân / cụm ngừng vẫn check-in được", () => {
  it("QL check-in đơn cụm C → checked_in_by_id = QL, lịch hiện tên QL", async () => {
    const c = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.C1.id,
      startAt: vn(TODAY, "18:00"),
    });
    const res = await postCheckIn(w.QL.cookie, c.id);
    expect(res.status).toBe(200);
    expect((await staffRowOf(c.id)).checkedInById).toBe(w.QL.user.id);
    const s = await getSchedule(w.QL.cookie, w.C.slug);
    const item = s.body.data.courts[0].bookings.find((b: { id: number }) => b.id === c.id);
    expect(item.checkedInBy).toEqual({ name: "Quản lý QA" });
  });

  it("A3 (sân ngừng) và X1 (cụm ngừng) → 200", async () => {
    const a3 = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.A3.id,
      startAt: vn(TODAY, "18:00"),
    });
    const x1 = await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: w.X1.id,
      startAt: vn(TODAY, "18:00"),
    });
    expect((await postCheckIn(w.NV.cookie, a3.id)).status).toBe(200);
    expect((await postCheckIn(w.NV.cookie, x1.id)).status).toBe(200);
  });
});

describe("TC-040: gỡ cụm rồi gọi (AC-02.5, ADR-0011)", () => {
  it("200 → gỡ → 404 (đơn không đổi) → gán lại → 200", async () => {
    const a1 = await mkD101(w);
    const a2 = await mkD101(w, { courtId: w.A2.id });
    expect((await postCheckIn(w.NV.cookie, a1.id)).status).toBe(200);
    await unassign(w.NV.user.id, w.A.id);
    try {
      const before = await staffRowOf(a2.id);
      const r = await postCheckIn(w.NV.cookie, a2.id);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("NOT_FOUND");
      await unchanged(a2.id, before);
    } finally {
      await assign(w.NV.user.id, w.A.id);
    }
    expect((await postCheckIn(w.NV.cookie, a2.id)).status).toBe(200);
  });
});

describe("TC-045: khách không huỷ được đơn CHECKED_IN (AC-04.3, my-account BR-07)", () => {
  it("huỷ → 422 BOOKING_NOT_CANCELLABLE; danh sách: CHECKED_IN, cancellable false", async () => {
    // Khách riêng (danh sách 'Sắp tới' chỉ có đơn này)
    const ka = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
    const d = await mkD101(w, { userId: ka.user.id });
    expect((await postCheckIn(w.NV.cookie, d.id)).status).toBe(200);
    const checked = await staffRowOf(d.id);
    at("2026-11-17T10:45:00.000Z"); // 17:45 17/11: D101 còn > 24 giờ
    const c = await cancelMine(ka.cookie, d.id);
    expect(c.status).toBe(422);
    expect(c.body.error).toEqual({
      code: "BOOKING_NOT_CANCELLABLE",
      message: "Đơn này không thể huỷ",
    });
    await unchanged(d.id, checked);
    const list = await listMine(ka.cookie);
    const item = list.body.data.find((b: { id: number }) => b.id === d.id);
    expect(item.status).toBe("CHECKED_IN");
    expect(item.cancellable).toBe(false);
  });
});

describe("TC-046: huỷ chuỗi bỏ qua buổi đã check-in (recurring BR-12)", () => {
  it("cancelledCount 3; buổi 1 vẫn CHECKED_IN", async () => {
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
    const ids: number[] = [];
    for (const day of [TODAY, "2026-11-26", "2026-12-03", "2026-12-10"]) {
      const b = await mkStaffBooking({
        userId: w.KA.user.id,
        courtId: w.A2.id,
        startAt: vn(day, "18:00"),
        recurringId: series.id,
      });
      ids.push(b.id);
    }
    expect((await postCheckIn(w.NV.cookie, ids[0]!)).status).toBe(200);
    at("2026-11-17T10:45:00.000Z");
    const res = await cancelSeries(w.KA.cookie, series.id);
    expect(res.status).toBe(200);
    expect(res.body.meta.cancelledCount).toBe(3);
    expect(res.body.data.cancellableCount).toBe(0);
    expect(res.body.data.status).toBe("ACTIVE");
    const first = await staffRowOf(ids[0]!);
    expect(first.status).toBe(BookingStatus.CHECKED_IN);
    expect(first.cancelledAt).toBeNull();
  });
});

describe("TC-047: đơn CHECKED_IN vẫn giữ chỗ", () => {
  it("lưới công khai BOOKED; đặt trùng → 409", async () => {
    const d = await mkD101(w);
    expect((await postCheckIn(w.NV.cookie, d.id)).status).toBe(200);
    at("2026-11-19T01:00:00.000Z"); // 08:00 VN
    const grid = await request(app).get(`/api/venues/${w.A.slug}/availability?date=${TODAY}`);
    expect(grid.status).toBe(200);
    const cells = grid.body.data.courts.find((c: { id: number }) => c.id === w.A1.id)
      .cells as Array<{
      start: string;
      status: string;
    }>;
    for (const start of ["18:00", "18:30", "19:00"]) {
      expect(cells.find((c) => c.start === start)?.status, start).toBe("BOOKED");
    }
    const res = await postBookingBody(w.KB.cookie, {
      courtId: w.A1.id,
      startAt: vn(TODAY, "18:30").toISOString(),
      endAt: vn(TODAY, "19:30").toISOString(),
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BOOKING_CONFLICT");
  });
});

import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { newSessionCode } from "../../lib/sessions/sessions";
import { signAccessToken } from "../auth/auth.token";
import { ensureTestDatabase } from "../../../test/db";
import {
  N0,
  TODAY,
  TOMORROW,
  YESTERDAY,
  type StaffWorld,
  assign,
  getStaffVenues,
  mkStaffBooking,
  staffWorld,
  unassign,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// staff-schedule TC-001..TC-006: GET /api/staff/venues (design 2.5, US-02, BR-01, BR-10).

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

const ids = (body: { data: Array<{ id: number }> }) => body.data.map((v) => v.id);

describe("TC-001: NV chỉ thấy cụm được gán, A→Z kiểu tiếng Việt", () => {
  it("đúng [A, B, D, E, X]; không C (không gán), không Y (ngừng, không đơn)", async () => {
    const res = await getStaffVenues(w.NV.cookie);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(ids(res.body)).toEqual([w.A.id, w.B.id, w.D.id, w.E.id, w.X.id]);
    for (const v of res.body.data) {
      expect(Object.keys(v).sort()).toEqual(["id", "isActive", "name", "slug"]);
    }
    const x = res.body.data.find((v: { id: number }) => v.id === w.X.id);
    expect(x).toEqual({ id: w.X.id, slug: w.X.slug, name: w.X.name, isActive: false });
    expect(res.body.meta).toEqual({ serverTime: "2026-11-19T10:45:00.000Z" });
  });
});

describe("TC-002, TC-003: Quản lý mọi cụm; nhân viên chưa gán → []", () => {
  it("QL thấy A, B, C, D, E, X (không Y), đúng thứ tự tương đối", async () => {
    const res = await getStaffVenues(w.QL.cookie);
    expect(res.status).toBe(200);
    const mine = ids(res.body).filter((id) =>
      [w.A, w.B, w.C, w.D, w.E, w.X, w.Y].some((v) => v.id === id),
    );
    // A→Z: Ánh Dương, Bình Minh, Đêm Xanh, Gió Nam, Hoàng Hôn, Sao Mai (C không ai gán vẫn có)
    expect(mine).toEqual([w.A.id, w.B.id, w.D.id, w.E.id, w.X.id, w.C.id]);
  });

  it("NV0 → 200, data []", async () => {
    const res = await getStaffVenues(w.NV0.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

describe("TC-004: cụm ngừng chỉ hiện khi hôm nay còn đơn chưa huỷ", () => {
  const cases: Array<
    [string, () => { courtId: number; startAt: Date; status: BookingStatus }, boolean]
  > = [
    [
      "CONFIRMED hôm nay",
      () => ({ courtId: w.Y1.id, startAt: vn(TODAY, "18:00"), status: BookingStatus.CONFIRMED }),
      true,
    ],
    [
      "PENDING hôm nay",
      () => ({ courtId: w.Y1.id, startAt: vn(TODAY, "18:00"), status: BookingStatus.PENDING }),
      true,
    ],
    [
      "CHECKED_IN hôm nay",
      () => ({ courtId: w.Y1.id, startAt: vn(TODAY, "18:00"), status: BookingStatus.CHECKED_IN }),
      true,
    ],
    [
      "00:00 VN hôm nay",
      () => ({ courtId: w.Y1.id, startAt: vn(TODAY, "00:00"), status: BookingStatus.CONFIRMED }),
      true,
    ],
    [
      "sân ngừng của Y, hôm nay",
      () => ({ courtId: w.Y2.id, startAt: vn(TODAY, "18:00"), status: BookingStatus.CONFIRMED }),
      true,
    ],
    [
      "chỉ CANCELLED hôm nay",
      () => ({ courtId: w.Y1.id, startAt: vn(TODAY, "18:00"), status: BookingStatus.CANCELLED }),
      false,
    ],
    [
      "00:00 VN ngày mai",
      () => ({ courtId: w.Y1.id, startAt: vn(TOMORROW, "00:00"), status: BookingStatus.CONFIRMED }),
      false,
    ],
    [
      "hôm qua 23:00–24:00",
      () => ({
        courtId: w.Y1.id,
        startAt: vn(YESTERDAY, "23:00"),
        status: BookingStatus.CONFIRMED,
      }),
      false,
    ],
  ];

  it.each(cases)("%s", async (_label, make, visible) => {
    const spec = make();
    const row = await mkStaffBooking({ userId: w.KA.user.id, minutes: 60, ...spec });
    try {
      const res = await getStaffVenues(w.NV.cookie);
      expect(res.status).toBe(200);
      const y = res.body.data.find((v: { id: number }) => v.id === w.Y.id);
      if (visible)
        expect(y).toEqual({ id: w.Y.id, slug: w.Y.slug, name: w.Y.name, isActive: false });
      else expect(y).toBeUndefined();
    } finally {
      await deleteBookings({ where: { id: row.id } });
    }
  });
});

describe("TC-005: 401 / 403, no-store trên mọi response", () => {
  it("không cookie, cookie hỏng, user đã xoá → 401; khách → 403", async () => {
    const none = await getStaffVenues();
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe("UNAUTHORIZED");
    const broken = await getStaffVenues("access_token=abc.def.ghi");
    expect(broken.status).toBe(401);
    expect(broken.body.error.code).toBe("SESSION_EXPIRED");
    const gone = await getStaffVenues(
      `access_token=${signAccessToken({ id: 2_000_000_000, role: w.NV.user.role, tokenVersion: 0, sessionId: newSessionCode() })}`,
    );
    expect(gone.status).toBe(401);
    expect(gone.body.error.code).toBe("SESSION_EXPIRED");
    const customer = await getStaffVenues(w.KA.cookie);
    expect(customer.status).toBe(403);
    expect(customer.body.error.code).toBe("FORBIDDEN");
    for (const r of [none, broken, gone, customer]) {
      expect(r.headers["cache-control"]).toBe("no-store");
    }
  });
});

describe("TC-006: quyền đọc DB mỗi request (không cache)", () => {
  it("gỡ B → B biến mất ngay; gán lại → hiện lại", async () => {
    expect(ids((await getStaffVenues(w.NV.cookie)).body)).toContain(w.B.id);
    await unassign(w.NV.user.id, w.B.id);
    try {
      expect(ids((await getStaffVenues(w.NV.cookie)).body)).not.toContain(w.B.id);
    } finally {
      await assign(w.NV.user.id, w.B.id);
    }
    expect(ids((await getStaffVenues(w.NV.cookie)).body)).toContain(w.B.id);
  });
});

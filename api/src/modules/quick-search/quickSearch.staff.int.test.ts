import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { idsOf, qs } from "../../../test/quickSearchFixtures";
import { N0, TODAY, assign, mkStaffBooking, unassign, vn } from "../../../test/staffFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// TC-144..152 (ux-power BE-13): nhánh Nhân viên. "Bây giờ" = N0 (17:45 ngày 19/11/2026 giờ VN).
const T = `kq${uid()}`;
const phone = `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
type W = Awaited<ReturnType<typeof build>>;
let w: W;

const build = async () => {
  const sport = await createSport();
  const A = await createVenue({ name: `${T} Ánh Dương` });
  const B = await createVenue({ name: `${T} Bình Minh` });
  const C = await createVenue({ name: `${T} Sao Mai` });
  const A1 = await createCourt(A.id, sport.id, { name: "Sân 1" });
  const B1 = await createCourt(B.id, sport.id, { name: "Sân 1" });
  const C1 = await createCourt(C.id, sport.id, { name: "Sân 1" });
  const S = await createCustomer({ role: Role.STAFF, name: `NV ${T}` });
  const S0 = await createCustomer({ role: Role.STAFF, name: `NV0 ${T}` });
  const K = await createCustomer({ name: `Khách ${T} An`, phone });
  await assign(S.user.id, A.id);
  await assign(S.user.id, C.id);
  const mk = (courtId: number, startAt: Date, status?: BookingStatus) =>
    mkStaffBooking({ userId: K.user.id, courtId, startAt, ...(status ? { status } : {}) });
  const ok = await mk(A1.id, vn(TODAY, "18:00"));
  const late = await mk(C1.id, vn(TODAY, "23:30"));
  const nextDay = await mk(C1.id, vn("2026-11-20", "00:10"));
  const yesterday = await mk(A1.id, vn("2026-11-18", "18:00"));
  const tomorrow = await mk(A1.id, vn("2026-11-20", "18:00"));
  const cancelled = await mk(A1.id, vn(TODAY, "19:30"), BookingStatus.CANCELLED);
  const other = await mk(B1.id, vn(TODAY, "18:00"));
  return { A, B, C, S, S0, K, ok, late, nextDay, yesterday, tomorrow, cancelled, other };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await build();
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

const run = async (q: string, extra: Record<string, unknown> = {}, cookie = w.S.cookie) => {
  const res = await qs(cookie, q, extra);
  expect(res.status).toBe(200);
  return res.body.data;
};

describe("TC-144..148: phạm vi nhân viên", () => {
  it("chỉ đơn hôm nay chưa huỷ của cụm được gán, sắp theo giờ, có customerPhone", async () => {
    const d = await run(T);
    expect(idsOf(d.bookings)).toEqual([w.ok.id, w.late.id]);
    expect(d.bookings.items[0]).toMatchObject({
      customerName: `Khách ${T} An`,
      customerPhone: phone,
      matchedBy: "name",
    });
    // hôm qua, ngày mai, huỷ, cụm không gán (kể cả tìm đúng mã) không xuất hiện
    for (const b of [w.yesterday, w.tomorrow, w.cancelled, w.other, w.nextDay]) {
      expect(idsOf((await run(`#${b.id}`)).bookings)).toEqual([]);
      expect(idsOf(d.bookings)).not.toContain(b.id);
    }
    expect(idsOf((await run(`#${w.ok.id}`)).bookings)).toEqual([w.ok.id]);
    expect((await run(`#${w.ok.id}`)).bookings.items[0].matchedBy).toBe("code");
  });

  it("TC-146: email khách không khớp; SĐT khớp", async () => {
    expect((await run(w.K.user.email)).bookings.items).toEqual([]);
    const d = await run(phone);
    expect(idsOf(d.bookings)).toEqual([w.ok.id, w.late.id]);
    expect(d.bookings.items[0].matchedBy).toBe("phone");
  });

  it("TC-147: cụm không gán không lộ ra", async () => {
    expect(idsOf((await run(`${T} sao mai`)).venues)).toEqual([w.C.id]);
    expect((await run(`${T} binh minh`)).venues.items).toEqual([]);
  });

  it("TC-148: customers, staff là null", async () => {
    const d = await run(T);
    expect(d.customers).toBeNull();
    expect(d.staff).toBeNull();
  });
});

describe("TC-149..152", () => {
  it("TC-149: gỡ cụm khỏi nhân viên có hiệu lực ngay", async () => {
    await unassign(w.S.user.id, w.C.id);
    try {
      const d = await run(T);
      expect(idsOf(d.bookings)).toEqual([w.ok.id]);
      expect((await run(`${T} sao mai`)).venues.items).toEqual([]);
    } finally {
      await assign(w.S.user.id, w.C.id);
    }
  });

  it("TC-150: tham số lạ bị bỏ", async () => {
    const d = await run(T, { venueId: w.B.id, role: "ADMIN", scope: "all", date: "2026-11-18" });
    expect(idsOf(d.bookings)).toEqual([w.ok.id, w.late.id]);
    expect(d.customers).toBeNull();
  });

  it("TC-151: chưa gán cụm nào → mọi nhóm rỗng", async () => {
    const d = await run(T, {}, w.S0.cookie);
    expect(d.bookings.items).toEqual([]);
    expect(d.venues.items).toEqual([]);
  });

  it("TC-152: 23:30 hôm nay có; 00:10 ngày mai (giờ VN) không", async () => {
    const d = await run(T);
    expect(idsOf(d.bookings)).toContain(w.late.id);
    expect(idsOf(d.bookings)).not.toContain(w.nextDay.id);
  });
});

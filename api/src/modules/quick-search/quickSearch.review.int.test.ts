import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { idsOf, qs } from "../../../test/quickSearchFixtures";
import { N0, TODAY, assign, mkStaffBooking, vn } from "../../../test/staffFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// Review PR-2 ux-power: TB-1 (đơn khớp mã không bị LIMIT cắt) và T-3 (ESCAPE cho LIKE).
const T = `kr${uid()}`;
let staff: Awaited<ReturnType<typeof createCustomer>>;
let courtId: number;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  staff = await createCustomer({ role: Role.STAFF });
  const venue = await createVenue({ name: `${T} Cụm` });
  courtId = (await createCourt(venue.id, (await createSport()).id, { name: "Sân 1" })).id;
  await assign(staff.user.id, venue.id);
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

describe("TB-1: đơn khớp mã luôn đứng đầu nhánh Nhân viên", () => {
  it("hơn 6 đơn hôm nay khớp SĐT, đơn khớp mã bắt đầu muộn nhất vẫn là dòng đầu", async () => {
    const k = await createCustomer({ name: `${T} Khách` });
    const times = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "22:00"];
    const bookings = [];
    for (const t of times) {
      bookings.push(await mkStaffBooking({ userId: k.user.id, courtId, startAt: vn(TODAY, t) }));
    }
    const target = bookings[bookings.length - 1];
    if (!target) throw new Error("thiếu đơn");
    // SĐT chứa đúng mã đơn: q = mã vừa là mã đơn vừa khớp SĐT của cả 8 đơn
    await prisma.user.update({ where: { id: k.user.id }, data: { phone: `0900${target.id}` } });

    const res = await qs(staff.cookie, String(target.id));
    expect(res.status).toBe(200);
    const group = res.body.data.bookings;
    expect(group.items).toHaveLength(5);
    expect(group.hasMore).toBe(true);
    expect(group.items[0].id).toBe(target.id);
    expect(group.items[0].matchedBy).toBe("code");
    // Các dòng còn lại theo giờ bắt đầu tăng dần
    expect(idsOf(group).slice(1)).toEqual(bookings.slice(0, 4).map((b) => b.id));
  });
});

describe("T-3: LIKE có ESCAPE, % và _ là ký tự thường", () => {
  it("% và _ trong q chỉ khớp ký tự đó (tên khách, nhánh Nhân viên)", async () => {
    const pct = await createCustomer({ name: `${T}a%b` });
    const us = await createCustomer({ name: `${T}c_d` });
    const plain = await createCustomer({ name: `${T}aXXb` });
    const plain2 = await createCustomer({ name: `${T}cXd` });
    const mk = (userId: number) => mkStaffBooking({ userId, courtId, startAt: vn(TODAY, "20:00") });
    const [bp, bu, bx, by] = await Promise.all([
      mk(pct.user.id),
      mk(us.user.id),
      mk(plain.user.id),
      mk(plain2.user.id),
    ]);
    const a = await qs(staff.cookie, `${T}a%b`);
    expect(a.status).toBe(200);
    expect(idsOf(a.body.data.bookings)).toEqual([bp.id]);
    const b = await qs(staff.cookie, `${T}c_d`);
    expect(idsOf(b.body.data.bookings)).toEqual([bu.id]);
    expect(idsOf(b.body.data.bookings)).not.toContain(by.id);
    expect(idsOf(a.body.data.bookings)).not.toContain(bx.id);
    // Chỉ "%%" không khớp mọi đơn
    const all = await qs(staff.cookie, "%%");
    expect(all.status).toBe(200);
    expect(idsOf(all.body.data.bookings)).toEqual([]);
  });
});

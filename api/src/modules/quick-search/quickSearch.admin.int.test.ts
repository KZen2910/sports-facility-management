import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { type QsGroup, idsOf, qs } from "../../../test/quickSearchFixtures";
import { mkStaffBooking, vn } from "../../../test/staffFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// TC-138..143 (ux-power BE-12): nhánh Quản lý
const T = `kq${uid()}`;
let admin: Awaited<ReturnType<typeof createCustomer>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createCustomer({ role: Role.ADMIN, name: "Quản lý tìm nhanh" });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

type Person = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  matchedBy: string;
  masked: boolean;
  isActive: boolean;
};
const body = async (q: string) => {
  const res = await qs(admin.cookie, q);
  expect(res.status).toBe(200);
  return res.body.data as {
    bookings: QsGroup<Record<string, unknown> & { id: number }>;
    customers: QsGroup<Person>;
    staff: QsGroup<Person>;
    venues: QsGroup<{ id: number; isActive: boolean }>;
  };
};

describe("TC-138, TC-139: đơn chỉ tìm theo mã", () => {
  it("tìm 123 / #123 / #000123: đủ trường, đơn huỷ vẫn thấy; mã không tồn tại → rỗng; gõ chữ → không có đơn", async () => {
    const sport = await createSport();
    const venue = await createVenue({ name: `${T} Sao Mai` });
    const court = await createCourt(venue.id, sport.id, { name: "Sân 1" });
    const kh = await createCustomer({ name: `Nguyễn ${T} An` });
    const b = await mkStaffBooking({
      userId: kh.user.id,
      courtId: court.id,
      startAt: vn("2026-12-20", "18:00"),
    });
    const c = await mkStaffBooking({
      userId: kh.user.id,
      courtId: court.id,
      startAt: vn("2026-12-21", "18:00"),
      status: BookingStatus.CANCELLED,
    });
    for (const q of [String(b.id), `#${b.id}`, `#${String(b.id).padStart(8, "0")}`]) {
      const d = await body(q);
      expect(d.bookings.items).toHaveLength(1);
      expect(d.bookings.items[0]).toMatchObject({
        id: b.id,
        status: "CONFIRMED",
        startAt: b.startAt.toISOString(),
        endAt: b.endAt.toISOString(),
        courtName: "Sân 1",
        venue: { id: venue.id, slug: venue.slug, name: venue.name },
        customerName: `Nguyễn ${T} An`,
      });
    }
    expect((await body(`#${c.id}`)).bookings.items[0]).toMatchObject({
      id: c.id,
      status: "CANCELLED",
    });
    expect((await body("#2147483646")).bookings.items).toEqual([]);
    const text = await body(T);
    expect(text.bookings).toEqual({ items: [], hasMore: false });
    expect(idsOf(text.customers)).toContain(kh.user.id);
  });
});

describe("TC-140, TC-141: khách và nhân viên", () => {
  it("khớp tên / SĐT / email; email chỉ trả khi khớp theo email; không lẫn vai trò", async () => {
    const phone = `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const kh = await createCustomer({ name: `Khách ${T} B`, phone });
    const nv = await createCustomer({ role: Role.STAFF, name: `NV ${T} C`, phone: null });
    const byName = await body(`${T} b`);
    const it0 = byName.customers.items.find((x) => x.id === kh.user.id)!;
    expect(it0).toMatchObject({
      name: `Khách ${T} B`,
      phone,
      email: null,
      matchedBy: "name",
      masked: false,
      isActive: true,
    });
    expect(idsOf(byName.staff)).not.toContain(nv.user.id);

    const byPhone = await body(phone.slice(0, 6) + " " + phone.slice(6));
    expect(byPhone.customers.items.find((x) => x.id === kh.user.id)?.matchedBy).toBe("phone");
    expect(byPhone.customers.items.find((x) => x.id === kh.user.id)?.email).toBeNull();
    const plus84 = await body(`+84${phone.slice(1)}`);
    expect(idsOf(plus84.customers)).toContain(kh.user.id);

    const byEmail = await body(kh.user.email);
    expect(byEmail.customers.items.find((x) => x.id === kh.user.id)).toMatchObject({
      email: kh.user.email,
      matchedBy: "email",
    });

    const staffRes = await body(`NV ${T}`);
    expect(idsOf(staffRes.staff)).toEqual([nv.user.id]);
    expect(idsOf(staffRes.customers)).not.toContain(nv.user.id);
    expect(staffRes.staff.items[0]).toMatchObject({ matchedBy: "name", email: null });
    const nvEmail = await body(nv.user.email);
    expect(nvEmail.staff.items[0]).toMatchObject({
      id: nv.user.id,
      matchedBy: "email",
      email: nv.user.email,
    });
  });
});

describe("TC-142: cụm sân bỏ dấu", () => {
  it("'dem xanh', 'binh minh' khớp có dấu; cụm ngừng vẫn trả với isActive:false", async () => {
    const a = await createVenue({ name: `${T} Đêm Xanh` });
    const b = await createVenue({ name: `${T} Bình Minh` });
    const x = await createVenue({ name: `${T} Hoàng Hôn`, isActive: false });
    const r1 = await body(`${T} dem xanh`);
    expect(idsOf(r1.venues)).toEqual([a.id]);
    expect(idsOf(await body(`${T.toUpperCase()} BINH MINH`).then((d) => d.venues))).toEqual([b.id]);
    const r3 = await body(`${T} hoang hon`);
    expect(r3.venues.items).toEqual([{ id: x.id, slug: x.slug, name: x.name, isActive: false }]);
  });
});

describe("TC-143: hasMore và thứ tự", () => {
  it("6 khách khớp → 5 dòng + hasMore; 5 khách → hasMore false; sắp name, id", async () => {
    const T2 = `kq${uid()}`;
    const made = [];
    for (let i = 1; i <= 6; i++) made.push(await createCustomer({ name: `${T2} Khách ${i}` }));
    const six = await body(T2);
    expect(six.customers.items).toHaveLength(5);
    expect(six.customers.hasMore).toBe(true);
    expect(six.customers.items.map((x) => x.name)).toEqual(
      [1, 2, 3, 4, 5].map((i) => `${T2} Khách ${i}`),
    );
    await prisma.user.delete({ where: { id: made[5]!.user.id } });
    const five = await body(T2);
    expect(five.customers.items).toHaveLength(5);
    expect(five.customers.hasMore).toBe(false);
  });
});

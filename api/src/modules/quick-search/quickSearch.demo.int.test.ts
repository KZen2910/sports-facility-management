import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { maskEmail, maskPhone } from "../../lib/maskContact";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { idsOf, qs } from "../../../test/quickSearchFixtures";
import { N0, TODAY, assign, mkStaffBooking, vn } from "../../../test/staffFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// TC-154..156 (BR-10): người xem demo chỉ khớp liên hệ của tài khoản seed; che PII ở máy chủ
const { DEMO_ADMIN, DEMO_STAFF, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-qsdemo-admin-${r()}@test.local`,
    DEMO_STAFF: `test-qsdemo-staff-${r()}@test.local`,
    SEED_CUSTOMER: `test-qsdemo-seed-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN, DEMO_STAFF] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_CUSTOMER] }));

const T = `kq${uid()}`;
const digits = () => String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
const P = `0912${digits().slice(0, 3)}`; // tiền tố chung của 2 khách
let demoAdmin: string;
let demoStaff: string;
let real: Awaited<ReturnType<typeof createCustomer>>;
let seed: Awaited<ReturnType<typeof createCustomer>>;
let bReal: { id: number };
let bSeed: { id: number };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const a = await createCustomer({ role: Role.ADMIN });
  demoAdmin = await cookieFor(
    await prisma.user.update({ where: { id: a.user.id }, data: { email: DEMO_ADMIN } }),
  );
  const s = await createCustomer({ role: Role.STAFF });
  demoStaff = await cookieFor(
    await prisma.user.update({ where: { id: s.user.id }, data: { email: DEMO_STAFF } }),
  );
  real = await createCustomer({ name: `Khách ${T} Thật`, phone: `${P}${digits().slice(0, 4)}` });
  const sd = await createCustomer({
    name: `Khách ${T} Seed`,
    phone: `${P}${digits().slice(0, 4)}`,
  });
  seed = {
    ...sd,
    user: await prisma.user.update({ where: { id: sd.user.id }, data: { email: SEED_CUSTOMER } }),
  };
  const venue = await createVenue({ name: `${T} Demo` });
  const court = await createCourt(venue.id, (await createSport()).id, { name: "Sân 1" });
  await assign(s.user.id, venue.id);
  bReal = await mkStaffBooking({
    userId: real.user.id,
    courtId: court.id,
    startAt: vn(TODAY, "18:00"),
  });
  bSeed = await mkStaffBooking({
    userId: seed.user.id,
    courtId: court.id,
    startAt: vn(TODAY, "20:00"),
  });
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

describe("TC-154: demo chỉ khớp liên hệ tài khoản seed", () => {
  it("tìm theo tiền tố SĐT chung: chỉ khách seed", async () => {
    const d = (await qs(demoAdmin, P)).body.data;
    expect(idsOf(d.customers)).toContain(seed.user.id);
    expect(idsOf(d.customers)).not.toContain(real.user.id);
    const it0 = d.customers.items.find((x: { id: number }) => x.id === seed.user.id);
    expect(it0).toMatchObject({ phone: seed.user.phone, masked: false });
  });
});

describe("TC-155b: matchedBy không dò được liên hệ của dòng bị che", () => {
  it("tên chứa đúng SĐT thật của chính khách: khớp theo tên, matchedBy luôn 'name'", async () => {
    const phone = `0913${digits()}`;
    const c = await createCustomer({ name: `Khách ${T} ${phone}`, phone });
    const d = (await qs(demoAdmin, phone)).body.data;
    const row = d.customers.items.find((x: { id: number }) => x.id === c.user.id);
    expect(row).toMatchObject({ masked: true, matchedBy: "name", email: null });
  });
});

describe("TC-155: che PII khách không seed", () => {
  it("tìm theo tên: thấy, phone che, email null, masked; dò SĐT / email đầy đủ: không thấy", async () => {
    const d = (await qs(demoAdmin, `${T} thật`)).body.data;
    const it0 = d.customers.items.find((x: { id: number }) => x.id === real.user.id);
    expect(it0).toMatchObject({
      phone: maskPhone(real.user.phone),
      email: null,
      masked: true,
      matchedBy: "name",
    });
    expect(maskPhone(real.user.phone)).toMatch(/^09\*+\d{2}$/);
    expect(maskEmail(real.user.email)).not.toBe(real.user.email);
    expect(idsOf((await qs(demoAdmin, real.user.phone!)).body.data.customers)).not.toContain(
      real.user.id,
    );
    expect(idsOf((await qs(demoAdmin, real.user.email)).body.data.customers)).not.toContain(
      real.user.id,
    );
    // seed khớp theo email: email đầy đủ
    const e = (await qs(demoAdmin, seed.user.email)).body.data.customers.items[0];
    expect(e).toMatchObject({ id: seed.user.id, email: seed.user.email, matchedBy: "email" });
  });
});

describe("TC-156: nhân viên demo", () => {
  it("customerPhone che với khách thật, giữ nguyên với khách seed; không dò SĐT thật", async () => {
    const d = (await qs(demoStaff, T)).body.data;
    const byId = new Map(d.bookings.items.map((b: { id: number }) => [b.id, b]));
    expect(byId.get(bReal.id)).toMatchObject({ customerPhone: maskPhone(real.user.phone) });
    expect(byId.get(bSeed.id)).toMatchObject({ customerPhone: seed.user.phone });
    expect(idsOf((await qs(demoStaff, real.user.phone!)).body.data.bookings)).toEqual([]);
    expect(idsOf((await qs(demoStaff, seed.user.phone!)).body.data.bookings)).toEqual([bSeed.id]);
  });
});

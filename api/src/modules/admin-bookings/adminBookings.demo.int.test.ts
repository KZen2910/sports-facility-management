import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  N0,
  REASON,
  adminWorld,
  getCalendar,
  getDetail,
  getList,
  mkB,
  mkD123,
  mkR12,
  mkSeries,
  postCancel,
  postCancelSeries,
  rowOf,
  vn,
} from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// Review bảo mật C-1 (che liên hệ khách thật với người xem demo) và TB-1 (Quản lý demo chỉ huỷ hộ
// đơn / chuỗi của tài khoản seed) – admin-bookings TC-150..TC-153. DEMO_READONLY_EMAILS và danh
// sách tài khoản seed được thay bằng email ngẫu nhiên của lần chạy (vi.mock).
const { DEMO_ADMIN, DEMO_STAFF, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-demo-admin-${r()}@test.local`,
    DEMO_STAFF: `test-demo-staff-${r()}@test.local`,
    SEED_CUSTOMER: `test-seed-customer-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return {
    ...original,
    env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN, DEMO_STAFF] },
  };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_CUSTOMER] }));

type Customer = { name: string; phone: string | null; email?: string; contactMasked: boolean };
type Item = { id: number; customer: Customer };
type Calendar = { courts: Array<{ bookings: Item[] }> };

let w: AdminWorld;
let demoAdmin: string;
let demoStaff: string;
let seed: { user: { id: number; email: string } };

const withEmail = async (role: Role, email: string, name: string, phone: string | null = null) => {
  const c = await createCustomer({ role, name, phone });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email } });
  return { user, cookie: await cookieFor(user) };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
  demoAdmin = (await withEmail(Role.ADMIN, DEMO_ADMIN, "Quản lý Demo")).cookie;
  const nv = await withEmail(Role.STAFF, DEMO_STAFF, "Nhân viên Demo");
  await prisma.staffVenue.create({ data: { userId: nv.user.id, venueId: w.A.id } });
  demoStaff = nv.cookie;
  seed = await withEmail(Role.CUSTOMER, SEED_CUSTOMER, "Khách hàng Demo", "0900000000");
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

const MASKED_KA = { name: "Nguyễn Văn An", phone: "09******67", contactMasked: true };
const SEED_FULL = { name: "Khách hàng Demo", phone: "0900000000", contactMasked: false };
const week = () => ({ venueId: w.A.id, from: "2026-11-23", to: "2026-11-29" });
const itemsOf = (body: { data: Calendar }) => body.data.courts.flatMap((c) => c.bookings);

const mkSeedBooking = () =>
  mkB({ userId: seed.user.id, courtId: w.A1.id, startAt: vn("2026-11-27", "18:00") });

describe("TC-150 (C-1): danh sách, chi tiết – người xem demo thấy liên hệ khách thật đã che", () => {
  it("danh sách: khách thật che SĐT + contactMasked true; khách seed đủ; Quản lý thường đủ", async () => {
    const d = await mkD123(w);
    const s = await mkSeedBooking();
    const demo = (await getList(demoAdmin, week())).body.data as Item[];
    expect(demo.find((i) => i.id === d.id)?.customer).toEqual(MASKED_KA);
    expect(demo.find((i) => i.id === s.id)?.customer).toEqual(SEED_FULL);
    const normal = (await getList(w.QL.cookie, week())).body.data as Item[];
    expect(normal.find((i) => i.id === d.id)?.customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "0901234567",
      contactMasked: false,
    });
  });

  it("chi tiết: email + SĐT khách thật che, không còn trong response; khách seed đủ", async () => {
    const d = await mkD123(w);
    const s = await mkSeedBooking();
    const res = await getDetail(demoAdmin, d.id);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    const email = w.KA.user.email;
    expect(res.body.data.customer).toEqual({
      ...MASKED_KA,
      email: `${email.slice(0, 1)}***${email.slice(email.lastIndexOf("@"))}`,
    });
    expect(JSON.stringify(res.body)).not.toContain(email);
    expect(JSON.stringify(res.body)).not.toContain("0901234567");
    expect((await getDetail(demoAdmin, s.id)).body.data.customer).toEqual({
      ...SEED_FULL,
      email: SEED_CUSTOMER,
    });
  });
});

describe("TC-151 (C-1): tìm `q` của người xem demo", () => {
  it("email / SĐT khách thật không khớp; họ tên khớp; email / SĐT tài khoản seed khớp", async () => {
    const d = await mkD123(w);
    const s = await mkSeedBooking();
    const ids = async (cookie: string, q: string) =>
      ((await getList(cookie, { ...week(), q })).body.data as Item[]).map((i) => i.id);
    const kaLocal = w.KA.user.email.slice(0, w.KA.user.email.indexOf("@"));
    expect(await ids(demoAdmin, kaLocal)).not.toContain(d.id);
    expect(await ids(demoAdmin, "0901234567")).not.toContain(d.id);
    expect(await ids(demoAdmin, "090123")).not.toContain(d.id);
    expect(await ids(demoAdmin, "Nguyễn Văn An")).toContain(d.id);
    expect(await ids(demoAdmin, SEED_CUSTOMER)).toContain(s.id);
    expect(await ids(demoAdmin, "0900000000")).toContain(s.id);
    // Quản lý thường vẫn tìm theo email / SĐT mọi khách
    expect(await ids(w.QL.cookie, kaLocal)).toContain(d.id);
    expect(await ids(w.QL.cookie, "0901234567")).toContain(d.id);
  });
});

describe("TC-152 (C-1): lịch tuần và lịch nhân viên của người xem demo", () => {
  it("GET /api/admin/calendar: SĐT khách thật che, khách seed đủ", async () => {
    const d = await mkD123(w);
    const s = await mkSeedBooking();
    const res = await getCalendar(demoAdmin, { venueId: w.A.id, week: "2026-11-23" });
    expect(res.status).toBe(200);
    const items = itemsOf(res.body);
    expect(items.find((i) => i.id === d.id)?.customer).toEqual(MASKED_KA);
    expect(items.find((i) => i.id === s.id)?.customer).toEqual(SEED_FULL);
  });

  it("GET /api/staff/venues/:slug/schedule: nhân viên demo thấy SĐT khách thật đã che", async () => {
    const today = await mkB({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-23", "20:00"),
    });
    const res = await request(app)
      .get(`/api/staff/venues/${w.A.slug}/schedule`)
      .set("Cookie", demoStaff);
    expect(res.status).toBe(200);
    expect(itemsOf(res.body).find((i) => i.id === today.id)?.customer).toEqual(MASKED_KA);
  });
});

const DEMO_403 = {
  error: { code: "DEMO_ACCOUNT_READONLY", message: "Tài khoản demo không được huỷ đơn này" },
};

describe("TC-153 (TB-1): Quản lý demo chỉ huỷ hộ đơn / chuỗi của tài khoản seed", () => {
  it("đơn khách thật → 403 DEMO_ACCOUNT_READONLY, no-store, đơn không đổi", async () => {
    const d = await mkD123(w);
    const before = await rowOf(d.id);
    const res = await postCancel(demoAdmin, d.id, { reason: REASON });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(DEMO_403);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(await rowOf(d.id)).toEqual(before);
  });

  it("đơn tài khoản seed → 200, huỷ thật", async () => {
    const s = await mkSeedBooking();
    const res = await postCancel(demoAdmin, s.id, { reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("CANCELLED");
    expect((await rowOf(s.id)).status).toBe(BookingStatus.CANCELLED);
  });

  it("đơn không tồn tại → 404 như cũ", async () => {
    const res = await postCancel(demoAdmin, 2_000_000_000, { reason: REASON });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("chuỗi khách thật → 403, không buổi nào đổi; chuỗi seed → 200", async () => {
    const r12 = await mkR12(w);
    const before = await Promise.all(r12.ids.map((id) => rowOf(id)));
    const res = await postCancelSeries(demoAdmin, r12.series.id, { reason: REASON });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(DEMO_403);
    expect(await Promise.all(r12.ids.map((id) => rowOf(id)))).toEqual(before);

    const mine = await mkSeries({
      userId: seed.user.id,
      courtId: w.B1.id,
      date: "2026-11-25",
      start: "18:00",
      weeks: 3,
    });
    const ok = await postCancelSeries(demoAdmin, mine.series.id, { reason: REASON });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ recurringId: mine.series.id, cancelledCount: 3 });
  });

  it("chuỗi không tồn tại → 404 'Không tìm thấy chuỗi định kỳ'", async () => {
    const res = await postCancelSeries(demoAdmin, 2_000_000_000, { reason: REASON });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Không tìm thấy chuỗi định kỳ");
  });

  it("Quản lý thường vẫn huỷ hộ đơn khách thật (200)", async () => {
    const d = await mkD123(w);
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
  });
});

// people TC-068 (Q8, C-1): người xem demo lọc theo khách thật – SĐT vẫn che, tên khách ở meta hiện
describe("people TC-068: demo + customerId", () => {
  it("đơn của KA, SĐT che, contactMasked true; meta.customer.name hiện đủ", async () => {
    const d = await mkD123(w);
    const res = await getList(demoAdmin, { customerId: w.KA.user.id });
    expect(res.status).toBe(200);
    const items = res.body.data as Item[];
    expect(items.map((i) => i.id)).toContain(d.id);
    for (const i of items) expect(i.customer).toEqual(MASKED_KA);
    expect(res.body.meta.customer).toEqual({ id: w.KA.user.id, name: "Nguyễn Văn An" });
    expect(JSON.stringify(res.body)).not.toContain("0901234567");
  });
});

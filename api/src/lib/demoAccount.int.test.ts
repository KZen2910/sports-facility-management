import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../app";
import { env } from "../config/env";
import { BookingStatus, Role } from "../generated/prisma/enums";
import { expSecondsOf, signCheckInCode } from "../modules/check-in-codes/checkInCode";
import { prisma } from "./prisma";
import {
  type AdminWorld,
  N0,
  REASON,
  adminWorld,
  getList,
  mkB,
  postCancel,
  rowOf,
  vn,
} from "../../test/adminBookingFixtures";
import { createCustomer } from "../../test/bookingFixtures";
import { ensureTestDatabase } from "../../test/db";
import { cleanupVenueData, cookieFor } from "../../test/venueFixtures";

// people H-1 (review bảo mật 2026-11-24): khi chế độ demo bật (DEMO_READONLY_EMAILS khác rỗng), tài
// khoản seed STAFF / ADMIN KHÔNG có trong biến vẫn là tài khoản demo ở mọi nơi (isDemoAccount).
// Danh sách demo chỉ có một email khác (LISTED); danh sách seed giả gồm nhân viên seed (vai staff2@),
// Quản lý seed và khách seed – đều thay bằng email ngẫu nhiên của lần chạy (vi.mock).
const { LISTED, SEED_STAFF2, SEED_ADMIN2, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    LISTED: `test-demo-listed-${r()}@test.local`,
    SEED_STAFF2: `test-seed-staff2-${r()}@test.local`,
    SEED_ADMIN2: `test-seed-admin2-${r()}@test.local`,
    SEED_CUSTOMER: `test-seed-customer-${r()}@test.local`,
  };
});
vi.mock("../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [LISTED] } };
});
vi.mock("./seedAccounts", () => ({
  SEED_ACCOUNT_EMAILS: [SEED_STAFF2, SEED_ADMIN2, SEED_CUSTOMER],
}));

type Customer = { name: string; phone: string | null; contactMasked: boolean };
type Item = { id: number; customer: Customer };

let w: AdminWorld;
let staff2: string;
let admin2: string;
let seedCustomer: { user: { id: number }; cookie: string };

const withEmail = async (role: Role, email: string, name: string, phone: string | null = null) => {
  const c = await createCustomer({ role, name, phone });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email } });
  return { user, cookie: await cookieFor(user) };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
  const nv = await withEmail(Role.STAFF, SEED_STAFF2, "Nhân viên Demo 2");
  await prisma.staffVenue.create({ data: { userId: nv.user.id, venueId: w.A.id } });
  staff2 = nv.cookie;
  admin2 = (await withEmail(Role.ADMIN, SEED_ADMIN2, "Quản lý Demo 2")).cookie;
  seedCustomer = await withEmail(Role.CUSTOMER, SEED_CUSTOMER, "Khách hàng Demo", "0900000000");
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0); // 09:00 Thứ Hai 23/11/2026 giờ VN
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
const checkIn = (cookie: string, id: number) =>
  request(app).post(`/api/staff/bookings/${id}/check-in`).set("Cookie", cookie);

describe("people H-1: nhân viên seed ngoài DEMO_READONLY_EMAILS (staff2@) là tài khoản demo", () => {
  it("lịch /api/staff: SĐT khách thật bị che, khách seed đủ", async () => {
    const ka = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-23", "20:00"),
    });
    const sd = await mkB({
      userId: seedCustomer.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-23", "20:00"),
    });
    const res = await request(app)
      .get(`/api/staff/venues/${w.A.slug}/schedule`)
      .set("Cookie", staff2);
    expect(res.status).toBe(200);
    const items = (res.body.data.courts as Array<{ bookings: Item[] }>).flatMap((c) => c.bookings);
    expect(items.find((i) => i.id === ka.id)?.customer).toEqual(MASKED_KA);
    expect(items.find((i) => i.id === sd.id)?.customer).toEqual(SEED_FULL);
  });

  it("verify mã QR (ui-polish đợt 6, review bảo mật T2): SĐT khách thật bị che như lịch", async () => {
    const ka = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-23", "20:00"),
    });
    const code = signCheckInCode(ka.id, expSecondsOf(ka.endAt), env.CHECKIN_QR_SECRET);
    const res = await request(app)
      .post("/api/staff/check-in-codes/verify")
      .set("Cookie", staff2)
      .send({ code });
    expect(res.status).toBe(200);
    expect(res.body.data.customer).toEqual(MASKED_KA);
  });

  it("check-in đơn khách thật → 403 DEMO_ACCOUNT_READONLY, đơn không đổi; nhân viên thường check-in được", async () => {
    const ka = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-23", "09:10"),
    });
    const before = await rowOf(ka.id);
    const res = await checkIn(staff2, ka.id);
    expect(res.status).toBe(403);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      error: {
        code: "DEMO_ACCOUNT_READONLY",
        message: "Tài khoản demo không được check-in đơn này",
      },
    });
    expect(await rowOf(ka.id)).toEqual(before);
    // Đối chứng: nhân viên không phải seed (w.NV, cùng cụm A)
    expect((await checkIn(w.NV.cookie, ka.id)).status).toBe(200);
  });

  it("check-in đơn khách seed → 200; đơn không tồn tại → 404 như cũ", async () => {
    const sd = await mkB({
      userId: seedCustomer.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-23", "09:10"),
    });
    const ok = await checkIn(staff2, sd.id);
    expect(ok.status).toBe(200);
    expect((await rowOf(sd.id))?.status).toBe(BookingStatus.CHECKED_IN);
    expect((await checkIn(staff2, 2_147_483_647)).status).toBe(404);
  });

  it("PATCH /api/me và POST /api/me/password → 403 (không đổi được hồ sơ / mật khẩu tài khoản dùng chung)", async () => {
    const patch = await request(app)
      .patch("/api/me")
      .set("Cookie", staff2)
      .send({ name: "Người lạ" });
    expect(patch.status).toBe(403);
    expect(patch.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    const pwd = await request(app).post("/api/me/password").set("Cookie", staff2).send({});
    expect(pwd.status).toBe(403);
    expect(pwd.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
  });

  it("khách seed ngoài danh sách KHÔNG tự thành demo: sửa hồ sơ được", async () => {
    const res = await request(app)
      .patch("/api/me")
      .set("Cookie", seedCustomer.cookie)
      .send({ name: "Khách hàng Demo", phone: "0900000000" });
    expect(res.status).toBe(200);
  });
});

describe("people H-1: Quản lý seed ngoài DEMO_READONLY_EMAILS là tài khoản demo", () => {
  it("people: thao tác ghi → 403 câu people; danh sách khách che liên hệ khách thật", async () => {
    const sc = await request(app)
      .post("/api/admin/staff")
      .set("Cookie", admin2)
      .send({ name: "X", email: "x@y.z", venueIds: [w.A.id] });
    expect(sc.status).toBe(403);
    expect(sc.body.error).toEqual({
      code: "DEMO_ACCOUNT_READONLY",
      message: "Tài khoản demo không được thực hiện thao tác này",
    });
    const list = await request(app)
      .get("/api/admin/customers")
      .query({ q: "Nguyễn Văn An" })
      .set("Cookie", admin2);
    expect(list.status).toBe(200);
    const ka = (
      list.body.data as Array<{ id: number; phone: string | null; contactMasked: boolean }>
    ).find((c) => c.id === w.KA.user.id);
    expect(ka).toMatchObject({ phone: "09******67", contactMasked: true });
  });

  it("admin-bookings: huỷ hộ đơn khách thật → 403; danh sách che SĐT; Quản lý thường đủ", async () => {
    const d = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-28", "18:00"),
    });
    const res = await postCancel(admin2, d.id, { reason: REASON });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("Tài khoản demo không được huỷ đơn này");
    const range = { venueId: w.A.id, from: "2026-11-28", to: "2026-11-28" };
    const demoList = (await getList(admin2, range)).body.data as Item[];
    expect(demoList.find((i) => i.id === d.id)?.customer).toMatchObject(MASKED_KA);
    const plain = (await getList(w.QL.cookie, range)).body.data as Item[];
    expect(plain.find((i) => i.id === d.id)?.customer.contactMasked).toBe(false);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type request from "supertest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getList } from "../../../test/adminBookingFixtures";
import { qs } from "../../../test/quickSearchFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  CL,
  type PeopleWorld,
  SL,
  mkB,
  peopleWorld,
  person,
  vn,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// Review code people "Nên sửa 4" (2026-11-24): quy tắc tìm `q` của người xem demo nằm ở 3 chỗ
// (people.view.ts userSearchWhere – nhân viên; people.customer.service.ts customerFilterSql – khách,
// SQL thô; adminBookings.service.ts buildWhere – đơn theo khách). Test này chạy CÙNG một bộ ca `q`
// qua cả 3 danh sách và tìm nhanh để 3 chỗ không lệch nhau:
//   - Quản lý thường: họ tên, email, SĐT (đủ / một phần / có dấu cách) đều khớp mọi người;
//   - Quản lý demo: người thật chỉ khớp theo họ tên; tài khoản seed khớp theo mọi thứ.
const { DEMO_ADMIN, SEED_STAFF, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-dsearch-admin-${r()}@test.local`,
    SEED_STAFF: `test-dsearch-seed-staff-${r()}@test.local`,
    SEED_CUSTOMER: `test-dsearch-seed-kh-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_STAFF, SEED_CUSTOMER] }));

type Who = { name: string; email: string; phone: string };
type Target = { real: Who; seed: Who; realId: number; seedId: number };
type Lister = (cookie: string, q: string) => Promise<number[]>;

const ids = (res: request.Response) => (res.body.data as Array<{ id: number }>).map((x) => x.id);

// Bộ ca `q` dựng từ một người; `contact` = ca dò theo liên hệ (bị chặn với người thật khi xem demo)
const CASES: Array<{ label: string; q: (p: Who) => string; contact: boolean }> = [
  { label: "họ tên", q: (p) => p.name, contact: false },
  {
    label: "email (phần trước @)",
    q: (p) => p.email.slice(0, p.email.indexOf("@")),
    contact: true,
  },
  { label: "email đầy đủ", q: (p) => p.email, contact: true },
  { label: "SĐT đầy đủ", q: (p) => p.phone, contact: true },
  { label: "SĐT một phần", q: (p) => p.phone.slice(0, 6), contact: true },
  {
    label: "SĐT có dấu cách",
    q: (p) => `${p.phone.slice(0, 4)} ${p.phone.slice(4, 7)} ${p.phone.slice(7)}`,
    contact: true,
  },
];

let w: PeopleWorld;
let demo: string;
const targets: Record<string, { list: Lister; t: Target }> = {};

const seedPerson = async (role: Role, email: string, name: string, phone: string) => {
  const p = await person(role, name, { phone });
  return prisma.user.update({ where: { id: p.user.id }, data: { email } });
};
const who = (u: { name: string; email: string; phone: string | null }): Who => ({
  name: u.name,
  email: u.email,
  phone: u.phone ?? "",
});

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
  const d = await person(Role.ADMIN, "Quản lý Demo tìm");
  demo = await cookieFor(
    await prisma.user.update({ where: { id: d.user.id }, data: { email: DEMO_ADMIN } }),
  );
  const seedStaff = await seedPerson(
    Role.STAFF,
    SEED_STAFF,
    `Nhân viên Demo ${w.run}`,
    "0900000012",
  );
  const seedKh = await seedPerson(
    Role.CUSTOMER,
    SEED_CUSTOMER,
    `Khách hàng Demo ${w.run}`,
    "0900000000",
  );

  // Họ tên riêng của lần chạy: tìm theo tên không bị đẩy khỏi trang 1 bởi dữ liệu test khác
  const realStaff = await prisma.user.update({
    where: { id: w.NV1.user.id },
    data: { name: `Trần Bình ${w.run}` },
  });
  const realKh = await prisma.user.update({
    where: { id: w.KA.user.id },
    data: { name: `Nguyễn An ${w.run}` },
  });
  const at = vn("2026-12-01", "18:00");
  const realB = await mkB({ userId: realKh.id, courtId: w.A1.id, startAt: at });
  const seedB = await mkB({ userId: seedKh.id, courtId: w.A2.id, startAt: at });

  targets["nhân viên (GET /api/admin/staff)"] = {
    list: async (cookie, q) => ids(await SL(cookie, { q })),
    t: { real: who(realStaff), seed: who(seedStaff), realId: realStaff.id, seedId: seedStaff.id },
  };
  targets["khách (GET /api/admin/customers)"] = {
    list: async (cookie, q) => ids(await CL(cookie, { q })),
    t: { real: who(realKh), seed: who(seedKh), realId: realKh.id, seedId: seedKh.id },
  };
  // Tìm nhanh (ux-power BE-12): cùng quy tắc `q` cho nhóm khách và nhóm nhân viên
  targets["khách (GET /api/quick-search)"] = {
    list: async (cookie, q) =>
      ids({ body: { data: (await qs(cookie, q)).body.data.customers.items } } as request.Response),
    t: { real: who(realKh), seed: who(seedKh), realId: realKh.id, seedId: seedKh.id },
  };
  targets["nhân viên (GET /api/quick-search)"] = {
    list: async (cookie, q) =>
      ids({ body: { data: (await qs(cookie, q)).body.data.staff.items } } as request.Response),
    t: { real: who(realStaff), seed: who(seedStaff), realId: realStaff.id, seedId: seedStaff.id },
  };
  targets["đơn (GET /api/admin/bookings)"] = {
    list: async (cookie, q) =>
      ids(await getList(cookie, { venueId: w.A.id, from: "2026-12-01", to: "2026-12-01", q })),
    t: { real: who(realKh), seed: who(seedKh), realId: realB.id, seedId: seedB.id },
  };
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("Nên sửa 4: cùng bộ ca `q` qua 3 danh sách", () => {
  for (const endpoint of [
    "nhân viên (GET /api/admin/staff)",
    "khách (GET /api/admin/customers)",
    "đơn (GET /api/admin/bookings)",
    "khách (GET /api/quick-search)",
    "nhân viên (GET /api/quick-search)",
  ]) {
    it(endpoint, async () => {
      const { list, t } = targets[endpoint]!;
      for (const c of CASES) {
        const realQ = c.q(t.real);
        const seedQ = c.q(t.seed);
        // Quản lý thường: khớp hết
        expect(await list(w.QL.cookie, realQ), `${c.label} – QL – thật`).toContain(t.realId);
        expect(await list(w.QL.cookie, seedQ), `${c.label} – QL – seed`).toContain(t.seedId);
        // Quản lý demo: người thật chỉ khớp theo họ tên; seed khớp mọi ca
        const demoReal = await list(demo, realQ);
        if (c.contact) expect(demoReal, `${c.label} – demo – thật`).not.toContain(t.realId);
        else expect(demoReal, `${c.label} – demo – thật`).toContain(t.realId);
        expect(await list(demo, seedQ), `${c.label} – demo – seed`).toContain(t.seedId);
      }
    });
  }
});

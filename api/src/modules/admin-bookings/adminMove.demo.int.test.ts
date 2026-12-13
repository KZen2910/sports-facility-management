import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  cookieFor,
  getOptions,
  mkB,
  moveBody,
  moveWorld,
  postMove,
  postUndo,
  snapshotOf,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd tài khoản demo: TC-032, TC-075, TC-076 (BR-14). DEMO_READONLY_EMAILS và danh sách
// tài khoản seed được thay bằng email ngẫu nhiên của lần chạy (vi.mock), như admin-bookings TB-1.
const { DEMO_ADMIN, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-demo-admin-${r()}@test.local`,
    SEED_CUSTOMER: `test-seed-customer-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_CUSTOMER] }));

let w: MoveWorld;
let demo: string;
let seed: { user: { id: number }; cookie: string };
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
const DEMO_MESSAGE = "Tài khoản demo không được dời đơn này";

const withEmail = async (role: Role, email: string, name: string) => {
  const c = await createCustomer({ role, name });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email } });
  return { user, cookie: await cookieFor(user) };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
  demo = (await withEmail(Role.ADMIN, DEMO_ADMIN, "Quản lý Demo")).cookie;
  seed = await withEmail(Role.CUSTOMER, SEED_CUSTOMER, "Khách hàng Demo");
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const mkFor = (userId: number) =>
  mkB({ userId, courtId: w.A1.id, startAt: vn("2026-12-09", "18:00"), price: 300_000 });

describe("TC-075: Quản lý demo dời / hoàn tác đơn của tài khoản seed", () => {
  it("200 cả dời lẫn hoàn tác; chi tiết movable true", async () => {
    const d = await mkFor(seed.user.id);
    const moved = await postMove(demo, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(moved.status).toBe(200);
    expect(moved.body.data.booking.movable).toBe(true);
    expect((await getOptions(demo, d.id, { date: "2026-12-11" })).status).toBe(200);
    const undone = await postUndo(demo, d.id, { moveId: moved.body.data.move.id });
    expect(undone.status).toBe(200);
  });
});

describe("TC-076: đơn của khách ngoài tài khoản seed → 403 DEMO_ACCOUNT_READONLY", () => {
  it("move, move-options, undo; đơn không đổi; chi tiết movable false", async () => {
    const d = await mkFor(w.KA.user.id);
    const before = await snapshotOf(d.id);
    const moved = await postMove(demo, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(moved.status).toBe(403);
    expect(moved.body.error).toEqual({
      code: "DEMO_ACCOUNT_READONLY",
      message: DEMO_MESSAGE,
    });
    const options = await getOptions(demo, d.id, { date: "2026-12-10" });
    expect(options.status).toBe(403);
    // hoàn tác của một lần dời do Quản lý thật làm
    const real = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    expect(real.status).toBe(200);
    const undo = await postUndo(demo, d.id, { moveId: real.body.data.move.id });
    expect(undo.status).toBe(403);
    expect(undo.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).courtId).toBe(w.A2.id);
    expect(before.courtId).toBe(w.A1.id);
  });
});

describe("TC-189: demo không dò được moveId (bảo mật T-1)", () => {
  it("undo đơn khách ngoài seed: moveId có thật và moveId không tồn tại đều 403 (không phân biệt được); đơn không tồn tại → 404", async () => {
    const d = await mkFor(w.KA.user.id);
    const real = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "18:00")));
    const ok = await postUndo(demo, d.id, { moveId: real.body.data.move.id });
    const missing = await postUndo(demo, d.id, { moveId: 2_000_000_000 });
    expect(ok.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(missing.body.error).toEqual(ok.body.error);
    expect((await postUndo(demo, 2_000_000_000, { moveId: 1 })).status).toBe(404);
  });
});

describe("TC-032: thứ tự 404 → 403 demo → 409 BOOKING_CHANGED", () => {
  it("đơn không tồn tại → 404; đơn khách ngoài seed + expected sai → 403 (không phải BOOKING_CHANGED)", async () => {
    const d = await mkFor(w.KA.user.id);
    const body = moveBody(d, to(w.A2.id, "2026-12-10", "18:00"));
    expect((await postMove(demo, 2_000_000_000, body)).status).toBe(404);
    const stale = { ...body, expected: { ...body.expected, courtId: w.A2.id } };
    const res = await postMove(demo, d.id, stale);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    // Quản lý thường với cùng body sai → 409
    expect((await postMove(w.QL.cookie, d.id, stale)).body.error.code).toBe("BOOKING_CHANGED");
  });
});

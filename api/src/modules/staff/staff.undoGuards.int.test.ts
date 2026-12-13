import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { deleteBookings } from "../../../test/bookingCleanup";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { type MoveWorld, N0, cookieFor, mkB, moveWorld, plus } from "../../../test/moveFixtures";
import { codeOf, eventsOf, postUndoCheckIn } from "../../../test/undoFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createStaffCheckInLimiter, createStaffLimiter } from "./staff.rateLimit";
import { createStaffRouter } from "./staff.routes";

// ux-power PR-1: TC-052 (nhân viên demo), TC-096 (rate limit check-in chung với hoàn tác).
// DEMO_READONLY_EMAILS và danh sách tài khoản seed được thay bằng email ngẫu nhiên (vi.mock), như people H-1.
const { DEMO_STAFF, SEED_CUSTOMER } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_STAFF: `test-demo-staff-${r()}@test.local`,
    SEED_CUSTOMER: `test-seed-customer-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_STAFF] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_CUSTOMER] }));

let w: MoveWorld;
let demo: string;
let seed: { user: { id: number }; cookie: string };
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];

const withEmail = async (role: Role, email: string, name: string) => {
  const c = await createCustomer({ role, name });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email } });
  return { user, cookie: await cookieFor(user) };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
  const staff = await withEmail(Role.STAFF, DEMO_STAFF, "Nhân viên Demo");
  demo = staff.cookie;
  await prisma.staffVenue.create({ data: { userId: staff.user.id, venueId: w.A.id } });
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

const soon = (userId: number, courtId = w.A1.id) =>
  mkB({ userId, courtId, startAt: plus(N0, 10 * 60_000), minutes: 60, price: 300_000 });

describe("TC-052: nhân viên demo hoàn tác check-in", () => {
  it("đơn của tài khoản seed: check-in + hoàn tác 200", async () => {
    const d = await soon(seed.user.id);
    const checkIn = await postCheckIn(demo, d.id);
    expect(checkIn.status).toBe(200);
    const undo = await postUndoCheckIn(demo, d.id, { eventId: checkIn.body.data.undo.eventId });
    expect(undo.status).toBe(200);
  });

  it("đơn khách thật: hoàn tác 403 DEMO_ACCOUNT_READONLY (không tới 422), đơn giữ CHECKED_IN", async () => {
    const d = await soon(w.KA.user.id);
    // Nhân viên thường check-in; nhân viên demo không được hoàn tác sự kiện đó
    const real = await postCheckIn(w.NV.cookie, d.id);
    expect(real.status).toBe(200);
    const eventId = real.body.data.undo.eventId as number;
    const denied = await postCheckIn(demo, d.id);
    expect(denied.status).toBe(403);
    expect(codeOf(denied)).toBe("DEMO_ACCOUNT_READONLY");
    vi.setSystemTime(plus(N0, 60_000)); // quá 30 giây: vẫn 403 trước 422
    const undo = await postUndoCheckIn(demo, d.id, { eventId });
    expect(undo.status).toBe(403);
    expect(codeOf(undo)).toBe("DEMO_ACCOUNT_READONLY");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CHECKED_IN",
    );
    expect(await eventsOf(d.id)).toHaveLength(1);
  });
});

describe("TC-096: check-in + hoàn tác chung một bộ đếm theo tài khoản, trước validate", () => {
  const appWith = (limit: number) => {
    const server = express();
    server.use(express.json());
    server.use(cookieParser());
    server.use(
      "/api/staff",
      createStaffRouter({
        limiter: createStaffLimiter(1000),
        checkInLimiter: createStaffCheckInLimiter(limit),
      }),
    );
    server.use(notFoundHandler);
    server.use(errorHandler);
    return server;
  };

  it("limit 3: check-in, hoàn tác (body sai vẫn đếm), hoàn tác → lượt 4 là 429", async () => {
    const server = appWith(3);
    const d = await soon(w.KA.user.id);
    const post = (path: string, cookie: string, body?: object) => {
      const req = request(server).post(`/api/staff/bookings/${d.id}/${path}`).set("Cookie", cookie);
      return body ? req.send(body) : req;
    };
    const checkIn = await post("check-in", w.NV.cookie);
    expect(checkIn.status).toBe(200);
    const eventId = checkIn.body.data.undo.eventId as number;
    expect((await post("check-in/undo", w.NV.cookie, {})).status).toBe(400);
    expect((await post("check-in/undo", w.NV.cookie, { eventId })).status).toBe(200);
    const blocked = await post("check-in/undo", w.NV.cookie, { eventId });
    expect(blocked.status).toBe(429);
    expect(codeOf(blocked)).toBe("TOO_MANY_REQUESTS");
    expect((await post("check-in", w.NV.cookie)).status).toBe(429);
  });
});

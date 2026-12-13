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
import {
  type MoveWorld,
  N0,
  cookieFor,
  mkB,
  mkD123,
  moveWorld,
  plus,
  vn,
} from "../../../test/moveFixtures";
import { codeOf, eventsOf, postUndoCancel } from "../../../test/undoFixtures";
import { postCancel } from "../../../test/adminBookingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createAdminCancelLimiter } from "./adminBookings.rateLimit";
import { createAdminBookingRouters } from "./adminBookings.routes";

// ux-power PR-1: TC-093 (ma trận quyền), TC-094 (demo), TC-018c (thứ tự lỗi demo trước 422),
// TC-095 (rate limit chung với huỷ, trước validate). DEMO_READONLY_EMAILS và danh sách tài khoản seed
// được thay bằng email ngẫu nhiên của lần chạy (vi.mock), như admin-bookings TB-1.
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
const REASON = "Sân 1 hỏng lưới";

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

describe("TC-093: ma trận quyền của POST /api/admin/bookings/:id/cancel/undo", () => {
  it("chưa đăng nhập 401; CUSTOMER 403; STAFF 403; ADMIN 200", async () => {
    const d = await mkD123(w);
    const cancel = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    const body = { eventId: cancel.body.data.undo.eventId };
    expect((await postUndoCancel(undefined, d.id, body)).status).toBe(401);
    for (const cookie of [w.KA.cookie, w.NV.cookie]) {
      const res = await postUndoCancel(cookie, d.id, body);
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe("FORBIDDEN");
    }
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CANCELLED",
    );
    const ok = await postUndoCancel(w.QL.cookie, d.id, body);
    expect(ok.status).toBe(200);
    expect(ok.get("Cache-Control")).toBe("no-store");
  });

  it("body không hợp lệ cũng bị chặn quyền trước validate (khách nhận 403, không phải 400)", async () => {
    const res = await postUndoCancel(w.KA.cookie, 1, {});
    expect(res.status).toBe(403);
  });
});

describe("TC-094, TC-018c: Quản lý demo", () => {
  it("huỷ hộ + hoàn tác đơn của tài khoản seed → 200", async () => {
    const d = await mkFor(seed.user.id);
    const cancel = await postCancel(demo, d.id, { reason: REASON });
    expect(cancel.status).toBe(200);
    const undo = await postUndoCancel(demo, d.id, { eventId: cancel.body.data.undo.eventId });
    expect(undo.status).toBe(200);
  });

  it("đơn khách ngoài seed: huỷ 403; hoàn tác sự kiện do Quản lý thật làm → 403 (không tới 422)", async () => {
    const d = await mkFor(w.KA.user.id);
    const denied = await postCancel(demo, d.id, { reason: REASON });
    expect(denied.status).toBe(403);
    expect(codeOf(denied)).toBe("DEMO_ACCOUNT_READONLY");
    expect(await eventsOf(d.id)).toHaveLength(0);

    const real = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    const eventId = real.body.data.undo.eventId as number;
    const undo = await postUndoCancel(demo, d.id, { eventId });
    expect(undo.status).toBe(403);
    expect(codeOf(undo)).toBe("DEMO_ACCOUNT_READONLY");
    // TC-018c: quá 30 giây thì vẫn là 403 (demo kiểm trước 422 UNDO_NOT_AVAILABLE)
    vi.setSystemTime(plus(N0, 60_000));
    const late = await postUndoCancel(demo, d.id, { eventId });
    expect(late.status).toBe(403);
    expect(codeOf(late)).toBe("DEMO_ACCOUNT_READONLY");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CANCELLED",
    );
  });

  it("đơn / sự kiện không tồn tại → 404 trước 403 demo", async () => {
    const d = await mkFor(w.KA.user.id);
    expect((await postUndoCancel(demo, d.id, { eventId: 2_000_000_000 })).status).toBe(404);
    expect((await postUndoCancel(demo, 2_000_000_000, { eventId: 1 })).status).toBe(404);
  });
});

describe("TC-095: rate limit chung với huỷ hộ, đặt TRƯỚC validate", () => {
  const appWith = (limit: number) => {
    const routers = createAdminBookingRouters({ cancelLimiter: createAdminCancelLimiter(limit) });
    const server = express();
    server.use(express.json());
    server.use(cookieParser());
    server.use("/api/admin/bookings", routers.bookings);
    server.use(notFoundHandler);
    server.use(errorHandler);
    return server;
  };

  it("limit 3 chung huỷ + hoàn tác: lượt 4 → 429; body sai vẫn bị đếm; Quản lý khác không ảnh hưởng", async () => {
    const server = appWith(3);
    const d = await mkD123(w);
    const post = (path: string, cookie: string, body: unknown) =>
      request(server)
        .post(`/api/admin/bookings/${d.id}/${path}`)
        .set("Cookie", cookie)
        .send(body as object);
    const cancel = await post("cancel", w.QL.cookie, { reason: REASON });
    expect(cancel.status).toBe(200);
    const eventId = cancel.body.data.undo.eventId as number;
    // body sai: 400 nhưng vẫn tính vào hạn mức (limiter trước validate)
    expect((await post("cancel/undo", w.QL.cookie, {})).status).toBe(400);
    expect((await post("cancel/undo", w.QL.cookie, { eventId })).status).toBe(200);
    const blocked = await post("cancel/undo", w.QL.cookie, { eventId });
    expect(blocked.status).toBe(429);
    expect(codeOf(blocked)).toBe("TOO_MANY_REQUESTS");
    expect((await post("cancel", w.QL.cookie, { reason: REASON })).status).toBe(429);
    // Quản lý khác có bộ đếm riêng
    expect((await post("cancel/undo", w.QL2.cookie, { eventId })).status).toBe(422);
  });
});

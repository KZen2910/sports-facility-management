import { deleteBookings } from "../../../test/bookingCleanup";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  mkD123,
  moveBody,
  moveWorld,
  snapshotOf,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createAdminBookingRouters } from "./adminBookings.routes";
import { createAdminMoveLimiter } from "./adminMove.rateLimit";

// admin-calendar-dnd rate limit (BR-14, Q14, Q-QA-1): TC-078..TC-080. Dựng router với limiter nhỏ.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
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

const appWith = (limit: number) => {
  const routers = createAdminBookingRouters({ moveLimiter: createAdminMoveLimiter(limit) });
  const server = express();
  server.use(express.json());
  server.use(cookieParser());
  server.use("/api/admin/bookings", routers.bookings);
  server.use(notFoundHandler);
  server.use(errorHandler);
  return server;
};

const move = (server: express.Express, cookie: string, id: number, body: unknown) =>
  request(server)
    .post(`/api/admin/bookings/${id}/move`)
    .set("Cookie", cookie)
    .send(body as object);
const undo = (server: express.Express, cookie: string, id: number, body: unknown) =>
  request(server)
    .post(`/api/admin/bookings/${id}/move/undo`)
    .set("Cookie", cookie)
    .send(body as object);

describe("TC-078: request thứ limit + 1 → 429", () => {
  it("limit 3: ba request đầu xử lý bình thường, request 4 → 429 TOO_MANY_REQUESTS, đơn không đổi", async () => {
    const server = appWith(3);
    const d = await mkD123(w);
    const to = { courtId: w.A2.id, date: "2026-12-10", time: "18:00" };
    const first = await move(server, w.QL.cookie, d.id, moveBody(d, to));
    expect(first.status).toBe(200);
    const moveId = first.body.data.move.id as number;
    expect((await undo(server, w.QL.cookie, d.id, { moveId })).status).toBe(200);
    const third = await move(server, w.QL.cookie, d.id, moveBody(d, to));
    expect(third.status).toBe(200); // request thứ 3 (biên) vẫn xử lý
    const before = await snapshotOf(d.id);
    const fourth = await undo(server, w.QL.cookie, d.id, { moveId: third.body.data.move.id });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(fourth.body.error.message).toBe(
      "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
    );
    expect(fourth.headers["retry-after"]).toBeDefined();
    expect(await snapshotOf(d.id)).toEqual(before);
  });
});

describe("TC-079: bộ đếm chung dời + hoàn tác, đếm mọi kết quả (kể cả 4xx, 400)", () => {
  it("lỗi 409 / 422 / 400 vẫn tính; request tiếp theo → 429", async () => {
    const server = appWith(4);
    const d = await mkD123(w);
    const to = { courtId: w.A2.id, date: "2026-12-10", time: "18:00" };
    expect((await move(server, w.QL.cookie, d.id, moveBody(d, to, "1"))).status).toBe(409);
    expect((await undo(server, w.QL.cookie, d.id, { moveId: 2_000_000_000 })).status).toBe(404);
    expect((await move(server, w.QL.cookie, d.id, { courtId: -1 })).status).toBe(400);
    expect(
      (await move(server, w.QL.cookie, d.id, moveBody(d, { ...to, courtId: w.A3.id }))).status,
    ).toBe(422);
    expect((await move(server, w.QL.cookie, d.id, moveBody(d, to))).status).toBe(429);
  });
});

describe("TC-080: khoá theo tài khoản, tách khỏi huỷ hộ và move-options", () => {
  it("Quản lý B không bị ảnh hưởng; huỷ hộ và move-options của A vẫn chạy", async () => {
    const server = appWith(1);
    const d = await mkD123(w);
    const to = { courtId: w.A2.id, date: "2026-12-10", time: "18:00" };
    expect((await move(server, w.QL.cookie, d.id, moveBody(d, to, "1"))).status).toBe(409);
    expect((await move(server, w.QL.cookie, d.id, moveBody(d, to))).status).toBe(429);
    const other = await move(server, w.QL2.cookie, d.id, moveBody(d, to));
    expect(other.status).toBe(200);
    // huỷ hộ có bộ đếm riêng; move-options không qua moveLimiter
    const cancel = await request(server)
      .post(`/api/admin/bookings/${d.id}/cancel`)
      .set("Cookie", w.QL.cookie)
      .send({ reason: "Sân 1 hỏng lưới" });
    expect(cancel.status).toBe(200);
    const options = await request(server)
      .get(`/api/admin/bookings/${d.id}/move-options`)
      .query({ date: "2026-12-10" })
      .set("Cookie", w.QL.cookie);
    expect([200, 422]).toContain(options.status); // đơn đã huỷ → 422; quan trọng là không phải 429
    expect(options.status).not.toBe(429);
  });
});

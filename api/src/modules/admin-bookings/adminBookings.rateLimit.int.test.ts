import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { adminCancelRateKey, createAdminCancelLimiter } from "./adminBookings.rateLimit";
import { createAdminBookingRouters } from "./adminBookings.routes";

// Review bảo mật TB-1 (TC-154): 2 route huỷ hộ có rate limit riêng theo TÀI KHOẢN, một bộ đếm chung.
// Dùng id không tồn tại / body sai: không cần dữ liệu đơn, request vẫn bị đếm (limiter trước validate).

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const appWith = (limit: number) => {
  const routers = createAdminBookingRouters({ cancelLimiter: createAdminCancelLimiter(limit) });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/admin/bookings", routers.bookings);
  app.use("/api/admin/recurring-bookings", routers.recurring);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};

const cancel = (app: express.Express, cookie: string, path = "/api/admin/bookings/2000000000") =>
  request(app).post(`${path}/cancel`).set("Cookie", cookie).send({ reason: "Sân 1 hỏng lưới" });

describe("TC-154: rate limit huỷ hộ theo tài khoản", () => {
  it("limit 3 chung 2 route: lượt 4 → 429 no-store; Quản lý khác không bị ảnh hưởng; GET không bị đếm", async () => {
    const app = appWith(3);
    const ql = await createCustomer({ role: Role.ADMIN });
    const ql2 = await createCustomer({ role: Role.ADMIN });

    expect((await cancel(app, ql.cookie)).status).toBe(404);
    expect((await cancel(app, ql.cookie, "/api/admin/recurring-bookings/2000000000")).status).toBe(
      404,
    );
    // body sai vẫn bị đếm (limiter đặt trước validate)
    const bad = await request(app)
      .post("/api/admin/bookings/abc/cancel")
      .set("Cookie", ql.cookie)
      .send({});
    expect(bad.status).toBe(400);
    for (let k = 0; k < 3; k++) {
      expect(
        (await request(app).get("/api/admin/bookings/abc").set("Cookie", ql.cookie)).status,
      ).toBe(400);
    }

    const limited = await cancel(app, ql.cookie);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(limited.headers["cache-control"]).toBe("no-store");
    const limitedSeries = await cancel(app, ql.cookie, "/api/admin/recurring-bookings/2000000000");
    expect(limitedSeries.status).toBe(429);

    expect((await cancel(app, ql2.cookie)).status).toBe(404);
  });

  it("khách hàng bị 403 trước limiter, không tốn lượt", async () => {
    const app = appWith(1);
    const kh = await createCustomer();
    for (let k = 0; k < 3; k++) expect((await cancel(app, kh.cookie)).status).toBe(403);
  });

  it("khoá đếm admin-cancel:user:<id>", () => {
    const req = { user: { id: 7 } } as unknown as express.Request;
    expect(adminCancelRateKey(req)).toBe("admin-cancel:user:7");
  });
});

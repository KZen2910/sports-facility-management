import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { createCustomerCancelLimiter, customerCancelRateKey } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";

// Review bảo mật M-1: huỷ và hoàn tác huỷ của khách CHUNG một bộ đếm theo tài khoản.
beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const appWith = (limit: number) => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/me", createMeRouter({ cancelLimiter: createCustomerCancelLimiter(limit) }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};
const ID = 2000000000;
const cancel = (app: express.Express, cookie: string) =>
  request(app).post(`/api/me/bookings/${ID}/cancel`).set("Cookie", cookie).send({});
const undo = (app: express.Express, cookie: string) =>
  request(app)
    .post(`/api/me/bookings/${ID}/cancel/undo`)
    .set("Cookie", cookie)
    .send({ eventId: 1 });

describe("M-1: rate limit huỷ / hoàn tác huỷ của khách", () => {
  it("limit 3 chung 2 route: lượt 4 → 429; khách khác không bị ảnh hưởng", async () => {
    const app = appWith(3);
    const a = await createCustomer();
    const b = await createCustomer();
    expect((await cancel(app, a.cookie)).status).toBe(404);
    expect((await undo(app, a.cookie)).status).toBe(404);
    // body sai vẫn bị đếm (limiter đặt trước validate)
    expect(
      (
        await request(app)
          .post(`/api/me/bookings/${ID}/cancel/undo`)
          .set("Cookie", a.cookie)
          .send({})
      ).status,
    ).toBe(400);
    for (const fn of [cancel, undo]) {
      const res = await fn(app, a.cookie);
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
      expect(res.headers["cache-control"]).toBe("no-store");
    }
    expect((await cancel(app, b.cookie)).status).toBe(404);
  });

  it("chưa đăng nhập 401, đọc danh sách không bị đếm, khoá đếm theo tài khoản", async () => {
    const app = appWith(1);
    expect((await request(app).post(`/api/me/bookings/${ID}/cancel`)).status).toBe(401);
    const a = await createCustomer();
    for (let k = 0; k < 3; k++) {
      expect((await request(app).get("/api/me/bookings").set("Cookie", a.cookie)).status).toBe(200);
    }
    const req = { user: { id: 9 } } as unknown as express.Request;
    expect(customerCancelRateKey(req)).toBe("customer-cancel:user:9");
  });
});

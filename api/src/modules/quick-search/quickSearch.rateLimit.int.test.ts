import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { createRateLimiter } from "../../middlewares/rateLimit";
import {
  createQuickSearchIpLimiter,
  createQuickSearchLimiter,
  quickSearchRateKey,
  withQuickSearchIpLimit,
} from "./quickSearch.rateLimit";
import { createQuickSearchRouter } from "./quickSearch.routes";

// TC-157: limiter theo tài khoản, đếm sau kiểm vai trò
beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const appWith = (limit: number) => {
  const app = express();
  app.use(cookieParser());
  app.use(
    "/api/quick-search",
    createQuickSearchRouter({ limiter: createQuickSearchLimiter(limit) }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};
const get = (app: express.Express, cookie: string) =>
  request(app).get("/api/quick-search").query({ q: "an" }).set("Cookie", cookie);

describe("TC-157: quickSearchLimiter", () => {
  it("vượt hạn mức → 429; tài khoản khác đếm riêng; khách 403 không tiêu lượt", async () => {
    const app = appWith(2);
    const a = await createCustomer({ role: Role.ADMIN });
    const b = await createCustomer({ role: Role.STAFF });
    const kh = await createCustomer();
    expect((await get(app, a.cookie)).status).toBe(200);
    expect((await get(app, a.cookie)).status).toBe(200);
    const blocked = await get(app, a.cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút",
    });
    expect(blocked.headers["cache-control"]).toBe("no-store");
    expect((await get(app, b.cookie)).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await get(app, kh.cookie)).status).toBe(403);
  });

  it("TB-2: tìm nhanh có phiên dùng trần IP riêng, không tiêu mức chung của IP", async () => {
    const app = express();
    app.use(cookieParser());
    app.use(
      "/api",
      withQuickSearchIpLimit(
        createRateLimiter({ windowMs: 60_000, limit: 2, message: "chung" }),
        createQuickSearchIpLimiter(6),
      ),
    );
    app.get("/api/other", (_req, res) => {
      res.json({ ok: true });
    });
    app.use("/api/quick-search", createQuickSearchRouter({ limiter: createQuickSearchLimiter(2) }));
    app.use(notFoundHandler);
    app.use(errorHandler);

    const a = await createCustomer({ role: Role.ADMIN });
    const b = await createCustomer({ role: Role.STAFF });
    expect((await get(app, a.cookie)).status).toBe(200);
    expect((await get(app, a.cookie)).status).toBe(200);
    expect((await get(app, a.cookie)).status).toBe(429); // hết 60 / phút của tài khoản a
    // Tài khoản b cùng IP vẫn tìm được; mức chung (limit 2) không bị tìm nhanh tiêu
    expect((await get(app, b.cookie)).status).toBe(200);
    expect((await request(app).get("/api/other")).status).toBe(200);
    expect((await request(app).get("/api/other")).status).toBe(200);
    expect((await request(app).get("/api/other")).status).toBe(429);
    // Trần IP riêng vẫn chặn tổng: 4 lượt đã đếm, thêm 2 lượt nữa thì lượt tiếp theo 429
    expect((await get(app, b.cookie)).status).toBe(200);
    expect((await get(app, b.cookie)).status).toBe(429); // b hết lượt tài khoản
    expect((await get(app, a.cookie)).status).toBe(429);
  });

  it("khoá đếm theo tài khoản có tiền tố riêng", () => {
    const req = { user: { id: 7, role: Role.ADMIN, tokenVersion: 0 }, cookies: {} };
    expect(quickSearchRateKey(req as unknown as express.Request)).toBe("quick-search:user:7");
  });
});

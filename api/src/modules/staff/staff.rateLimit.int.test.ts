import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  createStaffCheckInLimiter,
  createStaffLimiter,
  createStaffIpLimiter,
  staffCheckInRateKey,
  staffRateKey,
  withStaffIpLimit,
} from "./staff.rateLimit";
import { createStaffRouter } from "./staff.routes";

// Review bảo mật T1 (design staff-schedule 2.8): /api/staff rate limit theo TÀI KHOẢN, request có
// phiên hợp lệ không đếm vào mức chung theo IP. Cần MySQL test (requireAuth đọc users).

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

type Limits = { global?: number; staffIp?: number; staff?: number; checkIn?: number };

// App thu nhỏ giống app.ts: cookieParser → withStaffIpLimit(chung, trần IP staff) → staffRouter
const appWith = ({ global = 1000, staffIp = 1000, staff = 1000, checkIn = 1000 }: Limits) => {
  const app = express();
  app.use(cookieParser());
  app.use(
    "/api",
    withStaffIpLimit(
      createRateLimiter({ windowMs: 60_000, limit: global, message: "chung" }),
      createStaffIpLimiter(staffIp),
    ),
  );
  app.get("/api/other", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(
    "/api/staff",
    createStaffRouter({
      limiter: createStaffLimiter(staff),
      checkInLimiter: createStaffCheckInLimiter(checkIn),
    }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};

const get = (app: express.Express, path: string, cookie?: string) => {
  const req = request(app).get(path);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

const expect429 = (res: request.Response) => {
  expect(res.status).toBe(429);
  expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
  expect(res.headers["cache-control"]).toBe("no-store");
};

describe("T1: staffLimiter theo tài khoản (staff:user:<id>)", () => {
  it("limit 3: lượt thứ 4 → 429 no-store; nhân viên khác (cùng IP) không bị ảnh hưởng", async () => {
    const app = appWith({ staff: 3 });
    const nv = await createCustomer({ role: Role.STAFF });
    const nv2 = await createCustomer({ role: Role.STAFF });

    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(200);
    expect((await get(app, "/api/staff/venues/khong-co/schedule", nv.cookie)).status).toBe(404);
    expect((await get(app, "/api/staff/venues/A_B/schedule", nv.cookie)).status).toBe(400);
    expect429(await get(app, "/api/staff/venues", nv.cookie));
    // check-in cũng đi qua staffLimiter
    expect429(await request(app).post("/api/staff/bookings/1/check-in").set("Cookie", nv.cookie));

    expect((await get(app, "/api/staff/venues", nv2.cookie)).status).toBe(200);
  });

  it("khách hàng (403) và phiên đã thu hồi (401) cũng bị đếm theo tài khoản", async () => {
    const app = appWith({ staff: 2 });
    const ka = await createCustomer();
    expect((await get(app, "/api/staff/venues", ka.cookie)).status).toBe(403);
    expect((await get(app, "/api/staff/venues", ka.cookie)).status).toBe(403);
    expect429(await get(app, "/api/staff/venues", ka.cookie));

    const nv = await createCustomer({ role: Role.STAFF });
    await prisma.user.update({
      where: { id: nv.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(401);
    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(401);
    expect429(await get(app, "/api/staff/venues", nv.cookie));
  });
});

describe("T1: staffCheckInLimiter (staff-checkin:user:<id>)", () => {
  it("limit 2: check-in thứ 3 → 429 kể cả id sai (400); xem lịch vẫn được", async () => {
    const app = appWith({ checkIn: 2 });
    const nv = await createCustomer({ role: Role.STAFF });
    const checkIn = (id: string) =>
      request(app).post(`/api/staff/bookings/${id}/check-in`).set("Cookie", nv.cookie);

    expect((await checkIn("abc")).status).toBe(400); // vẫn bị đếm
    expect((await checkIn("2147483646")).status).toBe(404);
    expect429(await checkIn("2147483646"));
    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(200);
  });

  it("khách hàng bị chặn 403 trước limiter check-in (không tiêu lượt check-in)", async () => {
    const app = appWith({ checkIn: 1 });
    const ka = await createCustomer();
    for (let i = 0; i < 3; i++) {
      const res = await request(app)
        .post("/api/staff/bookings/1/check-in")
        .set("Cookie", ka.cookie);
      expect(res.status).toBe(403);
    }
  });
});

describe("T1: /api/staff có phiên hợp lệ dùng trần IP riêng thay mức chung", () => {
  it("nhân viên chung IP không cạn mức chung; không phiên / token sai / route khác vẫn đếm theo IP", async () => {
    const app = appWith({ global: 2 });
    const nv = await createCustomer({ role: Role.STAFF });

    // Phiên hợp lệ: không đếm vào mức chung (5 lượt > limit 2; trần IP staff 1000), kể cả viết hoa
    for (let i = 0; i < 5; i++) {
      expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(200);
    }
    expect((await get(app, "/api/STAFF/venues", nv.cookie)).status).toBe(200);

    // Không cookie → 401, đếm theo IP: lượt 3 → 429
    expect((await get(app, "/api/staff/venues")).status).toBe(401);
    expect((await get(app, "/api/staff/venues")).status).toBe(401);
    expect429(await get(app, "/api/staff/venues"));
    // Token sai chữ ký cũng đếm theo IP
    expect429(await get(app, "/api/staff/venues", "access_token=khong-phai-jwt"));
    // Route khác /api/staff: vẫn mức chung theo IP dù có phiên; đường dẫn chỉ bắt đầu bằng "staff"
    expect429(await get(app, "/api/other", nv.cookie));
    expect429(await get(app, "/api/staffx", nv.cookie));

    // Nhân viên vẫn xem lịch được
    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(200);
  });

  it("trần IP riêng (limit 3): nhiều tài khoản (kể cả CUSTOMER) từ một IP bị chặn tổng; mức chung không bị tiêu", async () => {
    const app = appWith({ global: 2, staffIp: 3 });
    const nv = await createCustomer({ role: Role.STAFF });
    const ka = await createCustomer();
    const kb = await createCustomer();

    // Mỗi tài khoản còn nhiều lượt riêng (staffLimiter 1000), nhưng chung một IP: lượt 4 → 429
    expect((await get(app, "/api/staff/venues", ka.cookie)).status).toBe(403);
    expect((await get(app, "/api/staff/venues", kb.cookie)).status).toBe(403);
    expect((await get(app, "/api/staff/venues", nv.cookie)).status).toBe(200);
    expect429(await get(app, "/api/staff/venues", nv.cookie));
    expect429(await get(app, "/api/staff/venues", ka.cookie)); // tài khoản khác cũng bị chặn

    // Trần IP staff là bộ đếm riêng: mức chung (limit 2) chưa bị tiêu
    expect((await get(app, "/api/other")).status).toBe(200);
    expect((await get(app, "/api/other")).status).toBe(200);
    expect429(await get(app, "/api/other"));
  });

  it("khoá đếm: có req.user → theo tài khoản, tiền tố riêng từng limiter", () => {
    const req = { user: { id: 42, role: Role.STAFF, tokenVersion: 0 }, cookies: {} };
    expect(staffRateKey(req as unknown as express.Request)).toBe("staff:user:42");
    expect(staffCheckInRateKey(req as unknown as express.Request)).toBe("staff-checkin:user:42");
  });
});

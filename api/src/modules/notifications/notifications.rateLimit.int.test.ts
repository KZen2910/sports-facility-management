import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { plant } from "../../../test/notificationFixtures";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { withSessionIpLimit } from "../chat/chat.rateLimit";
import {
  createNotificationsAccountLimiter,
  createNotificationsReadLimiter,
} from "./notifications.rateLimit";
import { createNotificationsRouter } from "./notifications.routes";

// notification-center TC-1771: PATCH và read-all dùng CHUNG một bộ đếm theo tài khoản; GET không bị
// chặn. Router dựng với hạn mức nhỏ (3 lần / phút).
type Account = Awaited<ReturnType<typeof createCustomer>>;
let an: Account;
let binh: Account;

const miniApp = (limit: number) => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use(
    "/api/notifications",
    createNotificationsRouter({ readLimiter: createNotificationsReadLimiter(limit) }),
  );
  a.use(errorHandler);
  return a;
};

beforeAll(async () => {
  await ensureTestDatabase();
  an = await createCustomer({ name: "An" });
  binh = await createCustomer({ name: "Bình" });
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1771 – giới hạn đánh dấu đã đọc", () => {
  it("lần thứ 4 trong cửa sổ → 429; tài khoản khác không ảnh hưởng; GET không bị chặn", async () => {
    const app = miniApp(3);
    const row = await plant(an.user.id);
    const patch = (cookie: string) =>
      request(app).patch(`/api/notifications/${row.id}/read`).set("Cookie", cookie);
    expect((await patch(an.cookie)).status).toBe(200);
    expect((await patch(an.cookie)).status).toBe(200);
    expect(
      (await request(app).post("/api/notifications/read-all").set("Cookie", an.cookie)).status,
    ).toBe(200);
    const blocked = await patch(an.cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(blocked.body.error.message).toBe("Bạn thao tác quá nhanh, vui lòng thử lại sau");
    expect(
      (await request(app).patch("/api/notifications/999999/read").set("Cookie", binh.cookie))
        .status,
    ).toBe(404);
    for (let i = 0; i < 10; i++) {
      expect((await request(app).get("/api/notifications").set("Cookie", an.cookie)).status).toBe(
        200,
      );
      expect(
        (await request(app).get("/api/notifications/unread-count").set("Cookie", an.cookie)).status,
      ).toBe(200);
    }
  });
});

describe("TC-1853 (S1) – hỏi số chưa đọc không trừ vào trần IP chung", () => {
  it("21 phiên cùng IP gọi unread-count; sau đó /api/auth/me (mức chung 20) vẫn 200", async () => {
    const global = createRateLimiter({ windowMs: 60_000, limit: 20, message: "x" });
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use("/api", withSessionIpLimit(global));
    a.use("/api/notifications", createNotificationsRouter());
    a.get("/api/auth/me", (_req, res) => res.sendStatus(200));
    a.use(errorHandler);
    for (let i = 0; i < 21; i++) {
      const c = await createCustomer({ name: `Tab ${i}` });
      const res = await request(a).get("/api/notifications/unread-count").set("Cookie", c.cookie);
      expect(res.status).toBe(200);
    }
    expect((await request(a).get("/api/auth/me")).status).toBe(200);
  });
});

describe("TC-1854 (S1) – trần theo tài khoản cho mọi route thông báo", () => {
  it("GET lần thứ 4 của một tài khoản → 429; tài khoản khác vẫn 200", async () => {
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use(
      "/api/notifications",
      createNotificationsRouter({ accountLimiter: createNotificationsAccountLimiter(3) }),
    );
    a.use(errorHandler);
    const get = (cookie: string) =>
      request(a).get("/api/notifications/unread-count").set("Cookie", cookie);
    for (let i = 0; i < 3; i++) expect((await get(an.cookie)).status).toBe(200);
    const blocked = await get(an.cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect((await get(binh.cookie)).status).toBe(200);
  });
});

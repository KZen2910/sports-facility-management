import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { plant } from "../../../test/notificationFixtures";
import { createNotificationsReadLimiter } from "./notifications.rateLimit";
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

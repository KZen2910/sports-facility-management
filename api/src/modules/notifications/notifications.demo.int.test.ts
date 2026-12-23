import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { createInApp } from "./inApp";
import type { EmailData } from "./templates/types";
import { plant } from "../../../test/notificationFixtures";
import { resetSharedAccountCache } from "../chat/chat.shared";
import { createNotificationsReadLimiter } from "./notifications.rateLimit";
import { createNotificationsRouter } from "./notifications.routes";

// notification-center TC-1772, TC-1773: tài khoản DEMO dùng chung (email trong DEMO_READONLY_EMAILS giả).
const { DEMO, DEMO_ADMIN } = vi.hoisted(() => {
  const tag = Math.random().toString(36).slice(2, 10);
  return {
    DEMO: `test-demo-notif-${tag}@test.local`,
    DEMO_ADMIN: `test-demo-notif-admin-${tag}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO, DEMO_ADMIN] } };
});

type Account = Awaited<ReturnType<typeof createCustomer>>;
let demo: Account;

beforeAll(async () => {
  await ensureTestDatabase();
  const c = await createCustomer({ name: "Khách Demo" });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email: DEMO } });
  demo = { ...c, user };
  resetSharedAccountCache();
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1773 – tài khoản demo dùng đủ 4 route", () => {
  it("list, count, PATCH, read-all đều thành công; chỉ đổi dòng của chính tài khoản demo", async () => {
    const mine = await plant(demo.user.id);
    const other = await createCustomer({ name: "Người khác" });
    const theirs = await plant(other.user.id);
    const get = (url: string) => request(app).get(url).set("Cookie", demo.cookie);
    expect((await get("/api/notifications")).status).toBe(200);
    expect((await get("/api/notifications/unread-count")).status).toBe(200);
    const patch = await request(app)
      .patch(`/api/notifications/${mine.id}/read`)
      .set("Cookie", demo.cookie);
    expect(patch.status).toBe(200);
    const all = await request(app).post("/api/notifications/read-all").set("Cookie", demo.cookie);
    expect(all.status).toBe(200);
    const foreign = await request(app)
      .patch(`/api/notifications/${theirs.id}/read`)
      .set("Cookie", demo.cookie);
    expect(foreign.status).toBe(404);
    const row = await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(row.readAt).toBeNull();
  });
});

describe("TC-1772 – hạn mức khoá thêm IP với tài khoản dùng chung", () => {
  it("IP A hết hạn mức → 429; IP B cùng tài khoản vẫn 200", async () => {
    const a = express();
    a.set("trust proxy", true);
    a.use(express.json());
    a.use(cookieParser());
    a.use(
      "/api/notifications",
      createNotificationsRouter({ readLimiter: createNotificationsReadLimiter(2) }),
    );
    a.use(errorHandler);
    const row = await plant(demo.user.id);
    const patch = (ip: string) =>
      request(a)
        .patch(`/api/notifications/${row.id}/read`)
        .set("Cookie", demo.cookie)
        .set("X-Forwarded-For", ip);
    expect((await patch("203.0.113.1")).status).toBe(200);
    expect((await patch("203.0.113.1")).status).toBe(200);
    expect((await patch("203.0.113.1")).status).toBe(429);
    expect((await patch("203.0.113.2")).status).toBe(200);
  });
});

describe("TC-1857, TC-1858 (S4, S5) – người nhận demo không thấy tên khách thật và lý do huỷ", () => {
  it("Quản lý demo: tên khách thường → 'Khách'; lý do huỷ ẩn; chủ đơn vẫn thấy lý do", async () => {
    const adminAcc = await createCustomer({ role: Role.ADMIN, name: "Quản lý Demo" });
    await prisma.user.update({ where: { id: adminAcc.user.id }, data: { email: DEMO_ADMIN } });
    resetSharedAccountCache();
    const real = await createCustomer({ name: "Nguyễn Khách Thật" });
    const place = {
      venueName: "Ánh Dương",
      venueAddress: "12 Lê Lợi",
      courtName: "Sân 1",
    };
    const recipient = {
      email: real.user.email,
      userId: real.user.id,
      isActive: true,
      prefs: { bookingConfirmation: true, selfCancellation: true },
    };
    const booking = {
      id: 987654,
      startAt: new Date("2026-12-25T11:00:00.000Z"),
      endAt: new Date("2026-12-25T12:00:00.000Z"),
      totalPrice: new Prisma.Decimal(300000),
      sportName: "Pickleball",
      ...place,
    };
    const cancelled: EmailData = {
      kind: "BOOKING_CANCELLED_BY_ADMIN",
      recipient,
      booking,
      reason: "Lý do riêng tư tuỳ ý",
      position: null,
    };
    const context = {
      actorIds: [],
      customer: { id: real.user.id, name: real.user.name, isActive: true },
      venueIds: [],
      venueCounts: [],
      bookingId: booking.id,
      recurringId: null,
      count: 1,
    };
    await createInApp(
      { kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: booking.id },
      cancelled,
      context,
    );
    const demoRows = await prisma.notification.findMany({ where: { userId: adminAcc.user.id } });
    expect(demoRows).toHaveLength(1);
    expect(demoRows[0]?.body).not.toContain("Lý do");
    const mine = await prisma.notification.findMany({ where: { userId: real.user.id } });
    expect(mine[0]?.body).toContain("Lý do: Lý do riêng tư tuỳ ý");

    const confirmed: EmailData = {
      kind: "BOOKING_CONFIRMED",
      recipient,
      booking,
      createdAt: new Date(),
    };
    await createInApp({ kind: "BOOKING_CONFIRMED", bookingId: booking.id }, confirmed, context);
    const created = await prisma.notification.findMany({
      where: { userId: adminAcc.user.id, type: "BOOKING_CREATED" },
    });
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toContain("Khách đặt");
    expect(created[0]?.body).not.toContain("Nguyễn Khách Thật");
  });
});

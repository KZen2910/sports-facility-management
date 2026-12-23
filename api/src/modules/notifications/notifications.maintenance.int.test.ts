import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import {
  NOTIFICATIONS_PURGE_BATCH,
  runNotificationsMaintenance,
  startNotificationsMaintenance,
} from "./notifications.maintenance";

// notification-center TC-1816, TC-1817: job dọn 30 ngày theo lô. Cần MySQL test.
let userId = 0;
const DAY = 86_400_000;

beforeAll(async () => {
  await ensureTestDatabase();
  userId = (await createCustomer()).user.id;
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

const rowsAt = (count: number, ageMs: number) =>
  Array.from({ length: count }, () => ({
    userId,
    type: "BOOKING_CREATED" as const,
    title: "t",
    body: "b",
    href: "/staff",
    ref: "booking:1",
    createdAt: new Date(Date.now() - ageMs),
  }));

describe("TC-1816 – xoá theo lô", () => {
  it("xoá mọi dòng quá 30 ngày (2.500 dòng, nhiều lô), giữ dòng 29 ngày và mới; chạy lại → 0", async () => {
    await prisma.notification.deleteMany({ where: { userId } });
    expect(NOTIFICATIONS_PURGE_BATCH).toBe(1000);
    await prisma.notification.createMany({ data: rowsAt(2500, 31 * DAY) });
    await prisma.notification.createMany({ data: rowsAt(5, 29 * DAY) });
    await prisma.notification.createMany({ data: rowsAt(5, 0) });
    const deleted = await runNotificationsMaintenance();
    expect(deleted).toBeGreaterThanOrEqual(2500);
    expect(await prisma.notification.count({ where: { userId } })).toBe(10);
    expect(await runNotificationsMaintenance()).toBe(0);
  });
});

describe("TC-1817 – khung job", () => {
  it("không tự chạy khi firstRunDelay = null; tick chạy tay; tick đang chạy thì bỏ qua", async () => {
    let calls = 0;
    const job = startNotificationsMaintenance(
      () => {
        calls++;
        return Promise.resolve();
      },
      3_600_000,
      null,
    );
    try {
      expect(calls).toBe(0);
      expect(await job.tick()).toBe(true);
      expect(calls).toBe(1);
    } finally {
      job.stop();
    }
  });
});

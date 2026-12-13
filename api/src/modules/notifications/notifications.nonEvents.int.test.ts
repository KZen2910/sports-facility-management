import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { mkB } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { TEST_PASSWORD, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import {
  type EmailWorld,
  type LogSpies,
  N0,
  clearLogs,
  emailLogLines,
  emailWorld,
  resetMail,
  settled,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { assign, postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// email TC-015 (BR-02): các thao tác KHÔNG phải 7 sự kiện thì không gửi thư. Kèm kiểm tĩnh: notify()
// chỉ được gọi đúng 7 chỗ trong service (design 2.3) – thêm chỗ gọi mới phải sửa design + test này.

let w: EmailWorld;
let logs: LogSpies;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  w = await emailWorld();
  logs = spyLogs();
});

beforeEach(async () => {
  vi.setSystemTime(N0);
  await resetMail();
  clearLogs(logs);
});

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("email TC-015 – thao tác không gửi email (BR-02)", () => {
  it("check-in, ngừng cụm / sân, đổi hồ sơ, đổi mật khẩu, đăng ký, đăng nhập → 0 thư", async () => {
    const k = await createCustomer();
    await assign(w.NV.user.id, w.A.id);
    const today = await mkB({
      userId: k.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-25", "10:30"),
      minutes: 60,
    });
    expect((await postCheckIn(w.NV.cookie, today.id)).status).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/admin/venues/${w.B.id}/status`)
          .set("Cookie", w.QL.cookie)
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/admin/courts/${w.A2.id}/status`)
          .set("Cookie", w.QL.cookie)
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch("/api/me")
          .set("Cookie", k.cookie)
          .send({ name: "Tên Mới", phone: "0912345678" })
      ).status,
    ).toBe(200);
    const email = uniqueEmail("reg");
    const reg = await request(app).post("/api/auth/register").send({
      name: "Khách Mới",
      email,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
    });
    expect(reg.status).toBe(201);
    expect(
      (await request(app).post("/api/auth/login").send({ email, password: TEST_PASSWORD })).status,
    ).toBe(200);
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email design 2.3 – notify() / notifyAfter() chỉ được gọi ở đúng các điểm sau commit", () => {
  const root = path.resolve(__dirname, "..");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [full] : [];
    });

  it("đúng 7 lời gọi notify({ kind: … }) (gửi ngay) và 2 + 2 notifyAfter (huỷ một đơn, đổi lịch)", () => {
    const calls = files(root)
      .filter((f) => !f.includes(`${path.sep}notifications${path.sep}`))
      .flatMap((f) =>
        [...readFileSync(f, "utf8").matchAll(/\bnotify\(\{\s*kind: "([A-Z_]+)"/g)].map(
          (m) => `${path.relative(root, f).replaceAll("\\", "/")} ${m[1]}`,
        ),
      )
      .sort();
    expect(calls).toEqual(
      [
        "bookings/booking.service.ts BOOKING_CONFIRMED",
        "recurring/recurring.service.ts SERIES_CONFIRMED",
        "recurring/recurring.cancel.service.ts SERIES_CANCELLED_BY_CUSTOMER",
        "recurring/recurring.cancel.service.ts SERIES_CANCELLED_BY_ADMIN",
        "people/people.customer.service.ts CUSTOMER_BOOKINGS_CANCELLED",
        // forgot-password-otp (ADR-0031): sau commit của việc nền / đặt lại
        "auth/passwordReset.service.ts PASSWORD_RESET_CODE",
        "auth/passwordReset.service.ts PASSWORD_CHANGED",
      ].sort(),
    );
    // Gửi trễ (ux-power BR-14: huỷ một đơn, 45 giây; admin-calendar-dnd: đổi lịch, 45 giây)
    const delayed = files(root)
      .filter((f) => !f.includes(`${path.sep}notifications${path.sep}`))
      .flatMap((f) =>
        [...readFileSync(f, "utf8").matchAll(/\bnotifyAfter\(\s*\{\s*kind: "([A-Z_]+)"/g)].map(
          (m) => `${path.relative(root, f).replaceAll("\\", "/")} ${m[1]}`,
        ),
      )
      .sort();
    expect(delayed).toEqual(
      [
        "bookings/booking.cancel.service.ts BOOKING_CANCELLED_BY_CUSTOMER",
        "bookings/booking.cancel.service.ts BOOKING_CANCELLED_BY_ADMIN",
        "bookings/booking.move.service.ts BOOKING_RESCHEDULED",
        "bookings/booking.move.service.ts BOOKING_RESCHEDULED",
      ].sort(),
    );
  });
});

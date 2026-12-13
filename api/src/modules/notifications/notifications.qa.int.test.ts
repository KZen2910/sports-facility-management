import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { mkB, mkSeries, postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  type LogSpies,
  N0,
  emailLogLines,
  emailWorld,
  outbox,
  resetMail,
  settled,
  slotBody,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// QA bổ sung (chạy test 2026-11-26): phần còn thiếu của email TC-014 và TC-055.
// - TC-014: Quản lý demo (QLD, email trong DEMO_READONLY_EMAILS giả) huỷ hộ / ngừng khách thật →
//   403 DEMO_ACCOUNT_READONLY, 0 thư; huỷ hộ đơn đã check-in → 422 BOOKING_NOT_CANCELLABLE, 0 thư.
// - TC-055: response BK / RC / CS không thêm trường nào về email.
const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let w: EmailWorld;
let logs: LogSpies;
let qld: string;
const REASON = "Sân bảo trì mặt sân";
const EMAIL_KEYS = /email(sent|status)?$|notif|mail(ed)?$/i;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  w = await emailWorld();
  const c = await createCustomer({ role: Role.ADMIN, name: "Quản lý Demo" });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email: DEMO_ADMIN } });
  qld = await cookieFor(user);
});

beforeEach(async () => {
  vi.setSystemTime(N0);
  await resetMail();
  vi.restoreAllMocks();
  logs = spyLogs();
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

describe("email TC-014 (QA bổ sung) – Quản lý demo, đơn đã check-in → 0 thư", () => {
  it("QLD gọi AC / ARC / CS trên khách thật → 403 DEMO_ACCOUNT_READONLY; đơn vẫn giữ", async () => {
    const d = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-28", "18:00"),
    });
    const { series } = await mkSeries({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      date: "2026-12-02",
      start: "18:00",
      minutes: 60,
      weeks: 3,
    });
    const ac = await postCancel(qld, d.id, { reason: REASON });
    expect(ac.status).toBe(403);
    expect(ac.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    const arc = await postCancelSeries(qld, series.id, { reason: REASON });
    expect(arc.status).toBe(403);
    expect(arc.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    const cs = await request(app)
      .patch(`/api/admin/customers/${w.KA.user.id}/status`)
      .set("Cookie", qld)
      .send({ isActive: false, cancelUpcoming: true, reason: REASON });
    expect(cs.status).toBe(403);
    expect(cs.body.error.code).toBe("DEMO_ACCOUNT_READONLY");

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      BookingStatus.CONFIRMED,
    );
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.KA.user.id } })).isActive).toBe(
      true,
    );
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });

  it("QL huỷ hộ đơn đã check-in → 422 BOOKING_NOT_CANCELLABLE, 0 thư", async () => {
    const d = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-25", "10:00"),
      minutes: 60,
      status: BookingStatus.CHECKED_IN,
      checkedInAt: N0,
      checkedInById: w.NV.user.id,
    });
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("BOOKING_NOT_CANCELLABLE");
    expect(await settled()).toEqual([]);
    expect(emailLogLines(logs)).toEqual([]);
  });
});

describe("email TC-055 (QA bổ sung) – response BK / RC / CS không có trường email mới", () => {
  it("không khoá nào kiểu emailSent / notification trong body", async () => {
    const { cookie, user } = await createCustomer();
    const bk = await request(app)
      .post("/api/bookings")
      .set("Cookie", cookie)
      .send(slotBody(w.B1.id, "2026-12-03", "08:00", 60));
    expect(bk.status).toBe(201);
    expect(Object.keys(bk.body)).toEqual(["data"]);
    const rc = await postRecurring(cookie, seriesBody(w.B1.id, "2026-12-04", "08:00", 60, 2));
    expect(rc.status).toBe(201);
    const cs = await request(app)
      .patch(`/api/admin/customers/${user.id}/status`)
      .set("Cookie", w.QL.cookie)
      .send({ isActive: false, cancelUpcoming: true, reason: REASON });
    expect(cs.status).toBe(200);
    expect(Object.keys(cs.body.data).sort()).toEqual(["cancelledCount", "customer"]);
    expect(cs.body.data.cancelledCount).toBe(3);
    for (const body of [bk.body, rc.body, cs.body]) {
      const keys = [...Object.keys(body), ...Object.keys(body.data ?? {})];
      expect(keys.filter((k) => EMAIL_KEYS.test(k) && k !== "email")).toEqual([]);
    }
    // đặt, đặt chuỗi, ngừng kèm huỷ → đúng 3 thư
    expect((await settled()).map((m) => m.to)).toEqual([user.email, user.email, user.email]);
    expect(outbox()).toHaveLength(3);
  });
});

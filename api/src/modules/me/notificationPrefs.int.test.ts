import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import cookieParser from "cookie-parser";
import express from "express";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { mkB, postCancel } from "../../../test/adminBookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  type LogSpies,
  N0,
  clearLogs,
  emailLogLines,
  emailWorld,
  mailsTo,
  plus,
  resetMail,
  settled,
  slotBody,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { enqueue, setTransportForTest } from "../notifications/dispatcher";
import { createNotificationPrefsLimiter } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";

// account-tabs: /api/me/notification-preferences và chặn thư theo tuỳ chọn (TC-914..925). Cần MySQL.
// Thư huỷ gửi trễ (notifyAfter): giữ lại hàm chạy để kiểm "kiểm lúc gửi, không phải lúc xếp hàng".
const held = vi.hoisted(() => ({ runs: [] as Array<() => void>, hold: false }));
vi.mock("../notifications/delayed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../notifications/delayed")>()),
  scheduleDelayed: (run: () => void) => {
    if (held.hold) held.runs.push(run);
    else run();
    return "scheduled";
  },
}));

let w: EmailWorld;
let logs: LogSpies;

const get = (cookie?: string) => {
  const r = request(app).get("/api/me/notification-preferences");
  return cookie ? r.set("Cookie", cookie) : r;
};
const patch = (cookie: string | undefined, body: unknown, target: express.Express = app) => {
  const r = request(target).patch("/api/me/notification-preferences");
  if (cookie) r.set("Cookie", cookie);
  return r.send(body as object);
};
const setPref = (cookie: string, group: string, enabled: boolean) =>
  patch(cookie, { group, enabled });
const prefsOf = (id: number) =>
  prisma.user.findUniqueOrThrow({
    where: { id },
    select: { notifyBookingConfirmed: true, notifySelfCancelled: true },
  });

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
  held.hold = false;
  held.runs.length = 0;
  await resetMail();
  clearLogs(logs);
  await deleteBookings({ where: { userId: { in: [w.KA.user.id, w.KB.user.id] } } });
  await prisma.user.updateMany({
    where: { id: { in: [w.KA.user.id, w.KB.user.id] } },
    data: { notifyBookingConfirmed: true, notifySelfCancelled: true },
  });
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

describe("GET / PATCH preferences", () => {
  it("TC-914: mặc định 3 nhóm đúng thứ tự, nhóm 3 bắt buộc", async () => {
    const res = await get(w.KA.cookie);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data).toEqual({
      emailDeliveryEnabled: true,
      groups: [
        { key: "bookingConfirmation", enabled: true, required: false },
        { key: "selfCancellation", enabled: true, required: false },
        { key: "venueChanges", enabled: true, required: true },
      ],
    });
  });

  it("TC-915: tắt rồi bật lại lưu bền, chỉ đổi cột của nhóm đó", async () => {
    const off = await setPref(w.KA.cookie, "bookingConfirmation", false);
    expect(off.status).toBe(200);
    expect(off.body.data.groups[0]).toMatchObject({ key: "bookingConfirmation", enabled: false });
    expect(await prefsOf(w.KA.user.id)).toEqual({
      notifyBookingConfirmed: false,
      notifySelfCancelled: true,
    });
    expect((await get(w.KA.cookie)).body.data).toEqual(off.body.data);
    await setPref(w.KA.cookie, "bookingConfirmation", true);
    expect((await prefsOf(w.KA.user.id)).notifyBookingConfirmed).toBe(true);
  });

  it("TC-916: nhóm bắt buộc / lạ / sai kiểu → 400, DB không đổi", async () => {
    const bodies = [
      { group: "venueChanges", enabled: false },
      { group: "abc", enabled: false },
      { enabled: false },
      { group: "selfCancellation", enabled: "false" },
      { group: "selfCancellation", enabled: 0 },
      { group: "selfCancellation" },
    ];
    for (const body of bodies) {
      const res = await patch(w.KA.cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    expect(await prefsOf(w.KA.user.id)).toEqual({
      notifyBookingConfirmed: true,
      notifySelfCancelled: true,
    });
  });

  it("TC-917: userId / email gửi kèm bị bỏ, khách khác không đổi", async () => {
    const res = await patch(w.KA.cookie, {
      group: "selfCancellation",
      enabled: false,
      userId: w.KB.user.id,
      email: "x@test.local",
      notifyBookingConfirmed: false,
    });
    expect(res.status).toBe(200);
    expect(await prefsOf(w.KB.user.id)).toEqual({
      notifyBookingConfirmed: true,
      notifySelfCancelled: true,
    });
    expect(await prefsOf(w.KA.user.id)).toEqual({
      notifyBookingConfirmed: true,
      notifySelfCancelled: false,
    });
  });

  it("TC-918: STAFF / ADMIN 403, chưa đăng nhập 401", async () => {
    for (const u of [w.NV, w.QL]) {
      expect((await get(u.cookie)).status).toBe(403);
      const res = await setPref(u.cookie, "selfCancellation", false);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
    expect((await get()).status).toBe(401);
    expect((await patch(undefined, { group: "selfCancellation", enabled: false })).status).toBe(
      401,
    );
  });

  it("TC-919 / TC-920: demo xem được, không ghi; lần thứ 31 → 429", async () => {
    const demo = await createCustomer();
    const mk = (limit?: number) => {
      const a = express();
      a.use(express.json());
      a.use(cookieParser());
      a.use(
        "/api/me",
        createMeRouter({
          demoReadonlyEmails: [demo.user.email],
          ...(limit === undefined
            ? {}
            : { notificationPrefsLimiter: createNotificationPrefsLimiter(limit) }),
        }),
      );
      a.use(errorHandler);
      return a;
    };
    const demoApp = mk();
    expect(
      (await request(demoApp).get("/api/me/notification-preferences").set("Cookie", demo.cookie))
        .status,
    ).toBe(200);
    const blocked = await patch(
      demo.cookie,
      { group: "selfCancellation", enabled: false },
      demoApp,
    );
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect((await prefsOf(demo.user.id)).notifySelfCancelled).toBe(true);

    const small = mk(2);
    const normal = await createCustomer();
    for (let i = 0; i < 2; i++) {
      expect(
        (await patch(normal.cookie, { group: "selfCancellation", enabled: i === 0 }, small)).status,
      ).toBe(200);
    }
    const third = await patch(normal.cookie, { group: "selfCancellation", enabled: true }, small);
    expect(third.status).toBe(429);
    expect(third.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    });
  });

  it("TC-921: email tắt → emailDeliveryEnabled false, vẫn PATCH được", async () => {
    setTransportForTest(null);
    try {
      expect((await get(w.KA.cookie)).body.data.emailDeliveryEnabled).toBe(false);
      expect((await setPref(w.KA.cookie, "selfCancellation", false)).status).toBe(200);
    } finally {
      await resetMail();
    }
    expect((await get(w.KA.cookie)).body.data.emailDeliveryEnabled).toBe(true);
  });
});

describe("chặn thư theo tuỳ chọn", () => {
  it("TC-922: tắt N1 → đơn vẫn tạo, không thư, log opted_out; bật lại thì có thư", async () => {
    await setPref(w.KA.cookie, "bookingConfirmation", false);
    const res = await postBookingBody(w.KA.cookie, slotBody(w.A1.id, "2026-11-28", "18:00"));
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    expect(await settled()).toHaveLength(0);
    expect(emailLogLines(logs).some((l) => l.includes("result=skipped reason=opted_out"))).toBe(
      true,
    );
    const qr = await request(app)
      .get(`/api/me/bookings/${id}/check-in-code`)
      .set("Cookie", w.KA.cookie);
    expect(qr.status).toBe(200);

    await setPref(w.KA.cookie, "bookingConfirmation", true);
    const next = await postBookingBody(w.KA.cookie, slotBody(w.A1.id, "2026-11-28", "20:00"));
    expect(next.status).toBe(201);
    expect(mailsTo(w.KA.user.email)).toHaveLength(0);
    expect(await settled()).toHaveLength(1);
  });

  it("TC-923: tắt N2 trước giờ gửi trễ → thư huỷ bị bỏ lúc gửi", async () => {
    const b = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: plus(N0, 3 * 24 * 3_600_000),
    });
    held.hold = true;
    expect((await cancelMine(w.KA.cookie, b.id)).status).toBe(200);
    expect(held.runs).toHaveLength(1);
    await setPref(w.KA.cookie, "selfCancellation", false);
    held.runs[0]?.();
    expect(await settled()).toHaveLength(0);
    expect(emailLogLines(logs).some((l) => l.includes("reason=opted_out"))).toBe(true);
  });

  it("TC-924: tắt mọi nhóm, Quản lý huỷ hộ vẫn gửi thư; khách tự huỷ thì bị bỏ", async () => {
    await setPref(w.KA.cookie, "bookingConfirmation", false);
    await setPref(w.KA.cookie, "selfCancellation", false);
    const start = vn("2026-11-30", "18:00");
    const mine = await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: start });
    const theirs = await mkB({
      userId: w.KA.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-12-01", "18:00"),
    });
    expect((await postCancel(w.QL.cookie, theirs.id, { reason: "Sân bảo trì" })).status).toBe(200);
    expect((await cancelMine(w.KA.cookie, mine.id)).status).toBe(200);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe(w.KA.user.email);
    expect(mails[0]?.html).not.toContain("tắt loại email này");
  });

  it("TC-925: thư opted_out không tính hạn mức tài khoản (15 đơn, tắt N1 → không bị account_limit)", async () => {
    await setPref(w.KA.cookie, "bookingConfirmation", false);
    for (let i = 0; i < 12; i++) {
      await mkB({
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: vn("2026-12-10", "06:00"),
        minutes: 60,
      }).then(async (row) => {
        await prisma.booking.update({
          where: { id: row.id },
          data: { startAt: plus(vn("2026-12-10", "06:00"), i * 3_600_000 * 24) },
        });
      });
    }
    // 12 sự kiện N1 bị bỏ: không dòng nào vì hạn mức
    const rows = await prisma.booking.findMany({ where: { userId: w.KA.user.id } });
    for (const r of rows) enqueue({ kind: "BOOKING_CONFIRMED", bookingId: r.id });
    await settled();
    const lines = emailLogLines(logs);
    expect(lines.filter((l) => l.includes("reason=opted_out")).length).toBeGreaterThanOrEqual(12);
    expect(lines.some((l) => l.includes("account_limit"))).toBe(false);
  });

  it("TC-927: chân thư N1 / N2 có dòng hướng dẫn; N3 không có", async () => {
    const res = await postBookingBody(w.KA.cookie, slotBody(w.A1.id, "2026-11-28", "08:00"));
    expect(res.status).toBe(201);
    const [mail] = await settled();
    expect(mail?.html).toContain("Bạn có thể tắt loại email này trong Hồ sơ → Thông báo");
    expect(mail?.text).toContain("Bạn có thể tắt loại email này trong Hồ sơ → Thông báo");
  });
});

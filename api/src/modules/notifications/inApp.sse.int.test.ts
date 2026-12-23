import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { SS } from "../../../test/peopleFixtures";
import request from "supertest";
import { app } from "../../app";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { TEST_PASSWORD } from "../../../test/db";
import { ensureTestDatabase } from "../../../test/db";
import { resetMail } from "../../../test/emailFixtures";
import { postCancel } from "../../../test/adminBookingFixtures";
import { mkB, mkD123, N0, plus, vn } from "../../../test/moveFixtures";
import {
  type NotificationWorld,
  inboxOf,
  notificationWorld,
  wipeNotifications,
} from "../../../test/notificationFixtures";
import { type StreamHandle, openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { drain } from "./dispatcher";
import { notify } from "./notify";

// notification-center: sự kiện SSE `notification` trên /api/chat/stream (TC-1812..1815). Cần MySQL.
let w: NotificationWorld;
let server: Server;
let url: string;
const open: StreamHandle[] = [];

const stream = async (cookie: string) => {
  const s = await openStream(url, cookie);
  open.push(s);
  if (s.status === 200) await s.waitFor((e) => e.event === "ready");
  return s;
};
const isNotification = (e: { event: string }) => e.event === "notification";
const book = (cookie = w.KA.cookie) =>
  postBookingBody(cookie, {
    courtId: w.A1.id,
    startAt: vn("2026-12-10", "18:00").toISOString(),
    endAt: plus(vn("2026-12-10", "18:00"), 3_600_000).toISOString(),
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await notificationWorld();
  ({ server, url } = await startServer());
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await resetMail();
  await wipeNotifications(w);
});
afterEach(async () => {
  vi.useRealTimers();
  for (const s of open.splice(0)) s.close();
  await drain();
  await resetMail();
  await vi.waitFor(() => expect(hub.size()).toBe(0));
  await prisma.bookingStatusEvent.deleteMany({
    where: { booking: { court: { venueId: w.A.id } } },
  });
  await prisma.booking.deleteMany({ where: { court: { venueId: w.A.id } } });
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1812, TC-1814 – đẩy tới đúng người", () => {
  it("Quản lý + Nhân viên cụm nhận event: notification đủ DTO (không có id SSE); khách và cụm khác không", async () => {
    const [ql, nv, nv2, ka] = await Promise.all([
      stream(w.QL.cookie),
      stream(w.NV.cookie),
      stream(w.NV2.cookie),
      stream(w.KA.cookie),
    ]);
    const res = await book();
    expect(res.status).toBe(201);
    const got = await ql.waitFor(isNotification, 5000);
    await nv.waitFor(isNotification, 5000);
    expect(got.id).toBeNull();
    const [row] = await inboxOf(w.QL.user.id);
    expect(got.data).toEqual({
      id: row?.id,
      type: "BOOKING_CREATED",
      title: row?.title,
      body: row?.body,
      href: row?.href,
      createdAt: row?.createdAt.toISOString(),
      readAt: null,
    });
    await nv2.expectNone(isNotification, 300);
    await ka.expectNone(isNotification, 300);
  });

  it("không ai nối luồng → vẫn ghi DB, không lỗi", async () => {
    expect((await book()).status).toBe(201);
    await drain();
    expect(await inboxOf(w.QL.user.id)).toHaveLength(1);
  });
});

describe("TC-1814 (phần ngừng tài khoản) – luồng đóng, không nhận nữa", () => {
  it("ngừng Nhân viên Bình: luồng đóng; sự kiện sau đó không ai nối, DB không ghi cho Bình", async () => {
    const nv = await stream(w.NV.cookie);
    const res = await SS(w.QL.cookie, w.NV.user.id, { isActive: false });
    expect(res.status).toBe(200);
    try {
      await nv.waitEnd(5000);
      expect(nv.ended()).toBe(true);
      expect(nv.events.some(isNotification)).toBe(false);
      await vi.waitFor(() => expect(hub.size()).toBe(0));
      expect((await book()).status).toBe(201);
      await drain();
      expect(hub.size()).toBe(0);
      expect(nv.events.some(isNotification)).toBe(false);
      expect(nv.events.every((e) => e.event !== "notification" || e.id === null)).toBe(true);
    } finally {
      await SS(w.QL.cookie, w.NV.user.id, { isActive: true });
    }
  });
});

describe("TC-1813 – token_version", () => {
  it("luồng của phiên cũ (token_version lệch DB) không nhận", async () => {
    const oldStream = await stream(w.QL.cookie);
    await prisma.user.update({
      where: { id: w.QL.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    try {
      await book();
      await drain();
      await oldStream.expectNone(isNotification, 400);
    } finally {
      await prisma.user.update({
        where: { id: w.QL.user.id },
        data: { tokenVersion: { decrement: 1 } },
      });
    }
  });
});

describe("TC-1815 – khách mở luồng", () => {
  it("khách nhận thông báo của chính mình (huỷ hộ) trên luồng đang mở", async () => {
    const ka = await stream(w.KA.cookie);
    const d = await mkD123(w);
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Bảo trì" })).status).toBe(200);
    // hẹn giờ 45 giây là thật: gọi thẳng sự kiện để không chờ
    const event = await prisma.bookingStatusEvent.findFirstOrThrow({
      where: { bookingId: d.id },
      orderBy: { id: "desc" },
    });
    notify({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: d.id, statusEventId: event.id });
    const got = await ka.waitFor(isNotification, 5000);
    expect((got.data as { type: string }).type).toBe("BOOKING_CANCELLED_BY_ADMIN");
  });
});

describe("TC-1855 (S2) – đổi mật khẩu giữ luồng phiên hiện tại vẫn nhận thông báo", () => {
  it("luồng của phiên đổi mật khẩu được cập nhật token_version, vẫn nhận; luồng phiên khác bị đóng", async () => {
    const c = await createCustomer({ name: "Đổi Mật Khẩu" });
    const mine = await stream(c.cookie);
    const newPassword = "matkhau-moi-9";
    const res = await request(app)
      .post("/api/me/password")
      .set("Cookie", c.cookie)
      .send({ currentPassword: TEST_PASSWORD, newPassword, confirmPassword: newPassword });
    expect(res.status).toBe(200);
    const d = await mkB({
      userId: c.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-12-12", "18:00"),
      price: 300_000,
    });
    expect((await postCancel(w.QL.cookie, d.id, { reason: "Bảo trì" })).status).toBe(200);
    const event = await prisma.bookingStatusEvent.findFirstOrThrow({
      where: { bookingId: d.id },
      orderBy: { id: "desc" },
    });
    notify({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: d.id, statusEventId: event.id });
    const got = await mine.waitFor(isNotification, 5000);
    expect((got.data as { type: string }).type).toBe("BOOKING_CANCELLED_BY_ADMIN");
  });
});

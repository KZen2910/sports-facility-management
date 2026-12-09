import type { Server } from "node:http";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import type { SseSink } from "../../lib/realtime/sse";
import { postCancel, postCancelSeries, REASON } from "../../../test/adminBookingFixtures";
import { postBookingBody, rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { CS, deactivateBody } from "../../../test/peopleFixtures";
import { putDay, r } from "../../../test/pricingFixtures";
import { createRecurringRow, postRecurring, seriesBody } from "../../../test/recurringFixtures";
import {
  D,
  SLOTS_NOW,
  type SlotsWorld,
  frames,
  hubIdle,
  listen,
  newCustomer,
  noFrames,
  slotBody,
  slotsWorld,
  sleep,
  vnAt,
  wipeWorldBookings,
} from "../../../test/slotsFixtures";
import { type StreamHandle, startServer, stopServer } from "../../../test/sse";
import { checkInBooking } from "../bookings/booking.checkin.service";
import { cleanupVenueData, createBookingRow, createCourt, uid } from "../../../test/venueFixtures";

// realtime-slots: KHÔNG phát khi không có thay đổi, rollback, 409; lỗi phát không hỏng nghiệp vụ
// (TC-B01..B15). MySQL thật + luồng SSE thật.

let w: SlotsWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];
const A = () => w.venueA.slug;
const VENUE = JSON.stringify({ scope: "venue" });
const DATES = (...dates: string[]) => JSON.stringify({ scope: "dates", dates });

const row = (userId: number, courtId = w.a1.id, date = D, start = "18:00", hours = 1) => {
  const startAt = vnAt(date, start);
  return createBookingRow({
    userId,
    courtId,
    startAt,
    endAt: new Date(startAt.getTime() + hours * 3_600_000),
  });
};
const countOn = (courtId: number) => prisma.booking.count({ where: { courtId } });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  for (const c of [w.a1, w.a2, w.b1, w.o1]) {
    await prisma.priceRule.deleteMany({ where: { courtId: c.id } });
    await setRules(c.id, [rule("08:00", "22:00", 100_000)]);
  }
  ({ server, url } = await startServer());
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SLOTS_NOW);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const s of opened.splice(0)) s.close();
  // Gỡ cả sink giả test tự thêm vào hub
  publicHub.shutdown();
  publicHub.resetOptions();
  await hubIdle();
  await wipeWorldBookings(w);
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("realtime-slots không phát khi không có thay đổi", () => {
  it("realtime-slots TC-B01: đặt trùng 409 BOOKING_CONFLICT, không phát, không tạo đơn", async () => {
    const kb = await newCustomer("Khách B");
    await row(kb.user.id);
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BOOKING_CONFLICT");
    expect(await countOn(w.a1.id)).toBe(1);
    await noFrames(onA);
  });

  it("realtime-slots TC-B02: chuỗi có buổi thứ 3 trùng: 409, không buổi nào được tạo, không phát", async () => {
    const kb = await newCustomer("Khách B");
    await row(kb.user.id, w.a1.id, "2026-12-26");
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const res = await postRecurring(ka.cookie, seriesBody(w.a1.id, D, "18:00", 60, 8));
    expect(res.status).toBe(409);
    expect(await countOn(w.a1.id)).toBe(1);
    expect(await prisma.recurringBooking.count({ where: { courtId: w.a1.id } })).toBe(0);
    await noFrames(onA);
  });

  it("realtime-slots TC-B03: lỗi sau INSERT trong transaction thì rollback, 500, không phát", async () => {
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const real = prisma.$transaction.bind(prisma) as (
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) => Promise<unknown>;
    vi.spyOn(prisma, "$transaction").mockImplementation(((
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) =>
      real(async (tx) => {
        await fn(tx); // INSERT đã chạy trong transaction
        throw new Error("lỗi giả sau INSERT");
      }, opts)) as never);
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(500);
    vi.restoreAllMocks();
    expect(await countOn(w.a1.id)).toBe(0);
    await noFrames(onA);
  });

  it("realtime-slots TC-B04: dữ liệu sai, giờ quá khứ, sân / cụm ngừng thì không phát", async () => {
    const ka = await newCustomer();
    const off = await createCourt(w.venueA.id, w.pickleball.id, { isActive: false });
    const onA = await listen(url, A(), opened);
    const bad = [
      { startAt: vnAt(D, "18:00").toISOString(), endAt: vnAt(D, "19:00").toISOString() },
      slotBody(w.a1.id, "2026-12-09", "18:00", "19:00"),
      slotBody(off.id, D, "18:00", "19:00"),
      slotBody(w.venueN.id, D, "18:00", "19:00"),
    ];
    for (const body of bad) {
      const res = await postBookingBody(ka.cookie, body);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
    const inactiveVenueCourt = await prisma.court.findFirstOrThrow({
      where: { venueId: w.venueN.id },
    });
    const res = await postBookingBody(
      ka.cookie,
      slotBody(inactiveVenueCourt.id, D, "18:00", "19:00"),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await countOn(w.a1.id)).toBe(0);
    await noFrames(onA);
    await prisma.court.delete({ where: { id: off.id } }).catch(() => undefined);
  });

  it("realtime-slots TC-B05: gửi lại đơn của chính mình (ALREADY_BOOKED) không phát", async () => {
    const ka = await newCustomer();
    await row(ka.user.id);
    const onA = await listen(url, A(), opened);
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ALREADY_BOOKED");
    await noFrames(onA);
  });

  it("realtime-slots TC-B06: huỷ lần 2 (khách, Quản lý) và huỷ chuỗi đã hết buổi không phát", async () => {
    const ka = await newCustomer();
    const done = await createBookingRow({
      userId: ka.user.id,
      courtId: w.a1.id,
      startAt: vnAt(D, "18:00"),
      endAt: vnAt(D, "19:00"),
      status: BookingStatus.CANCELLED,
    });
    const series = await createRecurringRow({
      userId: ka.user.id,
      courtId: w.a2.id,
      date: D,
      start: "18:00",
      minutes: 60,
      weeks: 2,
      statuses: [BookingStatus.CANCELLED, BookingStatus.CANCELLED],
    });
    const onA = await listen(url, A(), opened);
    const mine = await request(app)
      .post(`/api/me/bookings/${done.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(mine.status).toBeGreaterThanOrEqual(400);
    expect(
      (await postCancel(w.adminCookie, done.id, { reason: REASON })).status,
    ).toBeGreaterThanOrEqual(400);
    const all = await postCancelSeries(w.adminCookie, series.series.id, { reason: REASON });
    expect(all.status).toBe(422);
    const own = await request(app)
      .post(`/api/me/recurring-bookings/${series.series.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(own.status).toBe(422);
    await noFrames(onA);
  });

  it("realtime-slots TC-B07: huỷ trễ (dưới 24 giờ) và huỷ đơn của người khác không phát", async () => {
    const ka = await newCustomer();
    const kb = await newCustomer("Khách B");
    const soon = await row(ka.user.id, w.a1.id, "2026-12-10", "18:00"); // còn 9 giờ
    const later = await row(ka.user.id, w.a2.id);
    const onA = await listen(url, A(), opened);
    const late = await request(app)
      .post(`/api/me/bookings/${soon.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(late.status).toBe(422);
    expect(late.body.error.code).toBe("CANCEL_DEADLINE_PASSED");
    const foreign = await request(app)
      .post(`/api/me/bookings/${later.id}/cancel`)
      .set("Cookie", kb.cookie);
    expect(foreign.status).toBe(404);
    expect(await prisma.booking.count({ where: { status: BookingStatus.CANCELLED } })).toBe(0);
    await noFrames(onA);
  });

  it("realtime-slots TC-B08, TC-B11: ngừng khách không huỷ / không có đơn thì không phát; có huỷ thì đúng một lần", async () => {
    const ka = await newCustomer();
    const empty = await newCustomer("Khách trống");
    await row(ka.user.id);
    const onA = await listen(url, A(), opened);
    const noCancel = await CS(w.adminCookie, ka.user.id, {
      isActive: false,
      cancelUpcoming: false,
    });
    expect(noCancel.status).toBe(200);
    expect(noCancel.body.data.cancelledCount).toBe(0);
    const noOrders = await CS(w.adminCookie, empty.user.id, deactivateBody());
    expect(noOrders.status).toBe(200);
    expect(noOrders.body.data.cancelledCount).toBe(0);
    await noFrames(onA);

    // Mở lại rồi ngừng kèm huỷ: đúng một khung (điểm 7), không phát lần hai từ lõi trong transaction
    await CS(w.adminCookie, ka.user.id, { isActive: true });
    const cancelling = await CS(w.adminCookie, ka.user.id, deactivateBody());
    expect(cancelling.body.data.cancelledCount).toBe(1);
    expect(await frames(onA)).toEqual([DATES(D)]);
  });

  it("realtime-slots TC-B09: check-in, ghi chú, đổi hồ sơ không phát", async () => {
    const ka = await newCustomer();
    // Đơn đang diễn ra (09:00–10:00 hôm nay) để check-in được
    const now = await row(ka.user.id, w.a1.id, "2026-12-10", "09:00");
    const onA = await listen(url, A(), opened);
    await checkInBooking({
      bookingId: now.id,
      actor: { userId: w.admin.id, role: Role.ADMIN },
      courtScope: {},
      now: new Date(SLOTS_NOW.getTime() + 60_000),
    });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: now.id } })).status).toBe(
      BookingStatus.CHECKED_IN,
    );
    const profile = await request(app)
      .patch("/api/me")
      .set("Cookie", ka.cookie)
      .send({ name: "Tên mới" });
    expect(profile.status).toBe(200);
    await noFrames(onA);
  });

  it("realtime-slots TC-B10: tạo cụm, tạo môn, đổi tên môn không phát", async () => {
    const onA = await listen(url, A(), opened);
    const slug = `qa-${uid()}`;
    const venue = await request(app)
      .post("/api/admin/venues")
      .set("Cookie", w.adminCookie)
      .send({
        name: `QA Cụm ${slug}`,
        slug,
        address: "Số 9 Đường Test",
        openTime: "06:00",
        closeTime: "22:00",
      });
    expect(venue.status).toBe(201);
    const sport = await request(app)
      .post("/api/admin/sports")
      .set("Cookie", w.adminCookie)
      .send({ name: `QA Môn ${uid()}` });
    expect(sport.status).toBe(201);
    const renamed = await request(app)
      .put(`/api/admin/sports/${sport.body.data.id}`)
      .set("Cookie", w.adminCookie)
      .send({ name: `QA Môn đổi ${uid()}` });
    expect(renamed.status).toBe(200);
    await noFrames(onA);
  });

  it("realtime-slots TC-B12: lưu bảng giá với giá trị y hệt cũ vẫn phát (ngoại lệ BR-02)", async () => {
    const onA = await listen(url, A(), opened);
    const res = await putDay(w.adminCookie, w.a1.id, 3, [r("08:00", "22:00", 100_000)]);
    expect(res.status).toBe(200);
    expect(await frames(onA)).toEqual([VENUE]);
  });
});

describe("realtime-slots phát SAU commit, lỗi phát không hỏng nghiệp vụ", () => {
  it("realtime-slots TC-B13: khi broadcast chạy, kết nối khác đã thấy dữ liệu đã commit", async () => {
    const ka = await newCustomer();
    const target = await row(ka.user.id);
    const seen: Promise<string | undefined>[] = [];
    vi.spyOn(publicHub, "broadcast").mockImplementation(() => {
      // prisma.* dùng kết nối khác với transaction của people; chỉ thấy dòng khi đã COMMIT
      seen.push(prisma.booking.findUnique({ where: { id: target.id } }).then((b) => b?.status));
    });
    publicHub.add(fakeSink(), { topic: w.venueA.id, ipKey: "x" });
    const res = await CS(w.adminCookie, ka.user.id, deactivateBody());
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(await seen[0]).toBe(BookingStatus.CANCELLED);
  });

  it("realtime-slots TC-B14: đọc DB để phát bị lỗi thì vẫn 201, chỉ ghi tên lỗi", async () => {
    const ka = await newCustomer();
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const orig = prisma.booking.findMany.bind(prisma.booking);
    vi.spyOn(prisma.booking, "findMany").mockImplementation(((args: object) =>
      JSON.stringify(args).includes('"venueId"')
        ? Promise.reject(new TypeError("chi tiết nhạy cảm 10.0.0.9"))
        : orig(args)) as never);
    publicHub.add(fakeSink(), { topic: w.venueA.id, ipKey: "ip-nhay-cam" });
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(201);
    expect(await countOn(w.a1.id)).toBe(1);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("TypeError");
    expect(logged).not.toContain("10.0.0.9");
    expect(logged).not.toContain("ip-nhay-cam");
    expect(logged).not.toContain(w.venueA.slug);
  });

  it("realtime-slots TC-B15: sink ném lỗi khi ghi thì 201, người nghe còn lại vẫn nhận, hub gỡ sink lỗi", async () => {
    const ka = await newCustomer();
    const broken = fakeSink();
    broken.write = () => {
      throw new Error("EPIPE");
    };
    publicHub.add(broken, { topic: w.venueA.id, ipKey: "broken" });
    const onA = await listen(url, A(), opened);
    expect(publicHub.topicSize(w.venueA.id)).toBe(2);
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(201);
    expect(await frames(onA)).toEqual([DATES(D)]);
    expect(publicHub.topicSize(w.venueA.id)).toBe(1);
    await sleep(10);
  });
});

function fakeSink(): SseSink & { chunks: string[] } {
  const chunks: string[] = [];
  return {
    chunks,
    write: (c: string) => (chunks.push(c), true),
    end: () => undefined,
    destroy: () => undefined,
    writableLength: 0,
    writableEnded: false,
    destroyed: false,
  };
}

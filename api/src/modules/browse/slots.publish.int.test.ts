import { deleteBookings } from "../../../test/bookingCleanup";
import type { Server } from "node:http";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import type { SseSink } from "../../lib/realtime/sse";
import { postCancel, postCancelSeries, REASON } from "../../../test/adminBookingFixtures";
import { postBookingBody, rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { CS, deactivateBody } from "../../../test/peopleFixtures";
import { copyCourts, copyDays, putDay, r } from "../../../test/pricingFixtures";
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
import { cleanupVenueData, createBookingRow, createCourt } from "../../../test/venueFixtures";

// realtime-slots: 16 điểm phát (TC-A01..A20) và chi phí truy vấn (TC-B17, TC-B18). Mỗi thao tác
// phải phát ĐÚNG MỘT khung tới đúng cụm, sau commit. MySQL thật + luồng SSE thật.

let w: SlotsWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];
const A = () => w.venueA.slug;
const B = () => w.venueB.slug;
const DATES = (...dates: string[]) => JSON.stringify({ scope: "dates", dates });
const VENUE = JSON.stringify({ scope: "venue" });
const bookingsRead = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter((c) => JSON.stringify(c[0] ?? {}).includes('"venueId"')).length;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  // Bảng giá trong giờ mở cửa mọi cụm (06:00–23:00 mặc định): thao tác sao chép bảng giá hợp lệ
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

describe("realtime-slots điểm phát 1–7: đơn đổi", () => {
  it("realtime-slots TC-A01: đặt sân phát đúng một lần dates của đúng cụm", async () => {
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, B(), opened);
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(201);
    expect(await frames(onA)).toEqual([DATES(D)]);
    expect(onB.raw()).not.toContain("event: slots");
  });

  it("realtime-slots TC-A02: đặt chuỗi 8 tuần chỉ báo 2 buổi trong 14 ngày, một lần", async () => {
    const ka = await newCustomer();
    const onA = await listen(url, A(), opened);
    const res = await postRecurring(ka.cookie, seriesBody(w.a1.id, D, "18:00", 60, 8));
    expect(res.status).toBe(201);
    expect(await frames(onA)).toEqual([DATES("2026-12-12", "2026-12-19")]);
  });

  it("realtime-slots TC-A03, TC-A04: khách huỷ đơn lẻ và một buổi của chuỗi", async () => {
    const ka = await newCustomer();
    const single = await createBookingRow({
      userId: ka.user.id,
      courtId: w.a1.id,
      startAt: vnAt(D, "18:00"),
      endAt: vnAt(D, "19:00"),
    });
    const { ids } = await createRecurringRow({
      userId: ka.user.id,
      courtId: w.a2.id,
      date: D,
      start: "18:00",
      minutes: 60,
      weeks: 4,
    });
    const onA = await listen(url, A(), opened);
    const first = await request(app)
      .post(`/api/me/bookings/${single.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(first.status).toBe(200);
    expect(await frames(onA)).toEqual([DATES(D)]);

    const second = await request(app)
      .post(`/api/me/bookings/${ids[0]}/cancel`)
      .set("Cookie", ka.cookie);
    expect(second.status).toBe(200);
    await sleep(400);
    expect(await frames(onA)).toEqual([DATES(D), DATES(D)]);
    const rest = await prisma.booking.count({
      where: { recurringId: { not: null }, courtId: w.a2.id, status: BookingStatus.CONFIRMED },
    });
    expect(rest).toBe(3);
  });

  it("realtime-slots TC-A05: Quản lý huỷ hộ phát một lần", async () => {
    const ka = await newCustomer();
    const row = await createBookingRow({
      userId: ka.user.id,
      courtId: w.a1.id,
      startAt: vnAt(D, "18:00"),
      endAt: vnAt(D, "19:00"),
    });
    const onA = await listen(url, A(), opened);
    const res = await postCancel(w.adminCookie, row.id, { reason: REASON });
    expect(res.status).toBe(200);
    expect(await frames(onA)).toEqual([DATES(D)]);
  });

  it("realtime-slots TC-A06, TC-A07: huỷ cả chuỗi (khách, Quản lý) phát 2 ngày trong 14 ngày, một lần", async () => {
    const ka = await newCustomer();
    const mk = () =>
      createRecurringRow({
        userId: ka.user.id,
        courtId: w.a1.id,
        date: D,
        start: "18:00",
        minutes: 60,
        weeks: 8,
      });
    const onA = await listen(url, A(), opened);
    const mine = await mk();
    const res = await request(app)
      .post(`/api/me/recurring-bookings/${mine.series.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(res.status).toBe(200);
    expect(await frames(onA)).toEqual([DATES("2026-12-12", "2026-12-19")]);

    await deleteBookings({ where: { courtId: w.a1.id } });
    await prisma.recurringBooking.deleteMany({ where: { courtId: w.a1.id } });
    const theirs = await mk();
    const admin = await postCancelSeries(w.adminCookie, theirs.series.id, { reason: REASON });
    expect(admin.status).toBe(200);
    await sleep(400);
    expect(await frames(onA)).toEqual([
      DATES("2026-12-12", "2026-12-19"),
      DATES("2026-12-12", "2026-12-19"),
    ]);
  });

  it("realtime-slots TC-A08, TC-A20: ngừng khách kèm huỷ phát mỗi cụm một lần, ngày không trùng", async () => {
    const ka = await newCustomer();
    const rows: [number, string, string][] = [
      [w.a1.id, D, "18:00"],
      [w.a2.id, D, "18:00"],
      [w.a1.id, "2026-12-13", "18:00"],
      [w.b1.id, D, "18:00"],
    ];
    for (const [courtId, date, start] of rows) {
      await createBookingRow({
        userId: ka.user.id,
        courtId,
        startAt: vnAt(date, start),
        endAt: vnAt(date, `${Number(start.slice(0, 2)) + 1}:00`),
      });
    }
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, B(), opened);
    const res = await CS(w.adminCookie, ka.user.id, deactivateBody());
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(4);
    expect(await frames(onA)).toEqual([DATES("2026-12-12", "2026-12-13")]);
    expect(await frames(onB)).toEqual([DATES(D)]);
  });
});

describe("realtime-slots biên cửa sổ 14 ngày và múi giờ", () => {
  const cancelAt = async (date: string, start: string) => {
    const ka = await newCustomer();
    const row = await createBookingRow({
      userId: ka.user.id,
      courtId: w.a1.id,
      startAt: vnAt(date, start),
      endAt: new Date(vnAt(date, start).getTime() + 3_600_000),
    });
    return postCancel(w.adminCookie, row.id, { reason: REASON });
  };

  it("realtime-slots TC-A17: ngày theo giờ VN, không theo UTC", async () => {
    const onA = await listen(url, A(), opened);
    expect((await cancelAt(D, "00:30")).status).toBe(200); // 17:30 UTC ngày 11/12
    expect(await frames(onA)).toEqual([DATES(D)]);
    expect((await cancelAt("2026-12-13", "06:00")).status).toBe(200); // 23:00 UTC ngày 12/12
    await sleep(400);
    expect(await frames(onA)).toEqual([DATES(D), DATES("2026-12-13")]);
  });

  it("realtime-slots TC-A18: hôm nay và +13 có, +14 không phát gì, 11/12 có", async () => {
    const onA = await listen(url, A(), opened);
    for (const date of ["2026-12-10", "2026-12-23", "2026-12-24", "2026-12-11"]) {
      expect((await cancelAt(date, "18:00")).status).toBe(200);
      await sleep(250);
    }
    expect(await frames(onA)).toEqual([
      DATES("2026-12-10"),
      DATES("2026-12-23"),
      DATES("2026-12-11"),
    ]);
  });

  it("realtime-slots TC-A19: huỷ chuỗi chỉ còn buổi ngoài 14 ngày thì không phát", async () => {
    const ka = await newCustomer();
    const far = await createRecurringRow({
      userId: ka.user.id,
      courtId: w.a1.id,
      date: "2026-12-24",
      start: "18:00",
      minutes: 60,
      weeks: 2,
    });
    const onA = await listen(url, A(), opened);
    const res = await postCancelSeries(w.adminCookie, far.series.id, { reason: REASON });
    expect(res.status).toBe(200);
    await noFrames(onA);
  });
});

describe("realtime-slots điểm phát 8–16: cấu hình đổi", () => {
  it("realtime-slots TC-A09, TC-A10: lưu giá một ngày, sao chép ngày: mỗi thao tác một khung venue", async () => {
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, B(), opened);
    expect((await putDay(w.adminCookie, w.a1.id, 1, [r("08:00", "22:00", 150_000)])).status).toBe(
      200,
    );
    expect(await frames(onA)).toEqual([VENUE]);
    expect((await copyDays(w.adminCookie, w.a1.id, 1, [2, 3, 4, 5, 6, 0])).status).toBe(200);
    await sleep(400);
    expect(await frames(onA)).toEqual([VENUE, VENUE]);
    expect(onB.raw()).not.toContain("event: slots");
  });

  it("realtime-slots TC-A11: sao chép sang nhiều sân phát mỗi cụm đúng một lần", async () => {
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, B(), opened);
    const a3 = await createCourt(w.venueA.id, w.pickleball.id, {
      name: "Sân 3",
      withPrices: false,
    });
    const res = await copyCourts(w.adminCookie, w.a1.id, [w.a2.id, a3.id, w.b1.id]);
    expect(res.status).toBe(200);
    expect(await frames(onA)).toEqual([VENUE]);
    expect(await frames(onB)).toEqual([VENUE]);
    await prisma.priceRule.deleteMany({ where: { courtId: a3.id } });
    await prisma.court.delete({ where: { id: a3.id } });
  });

  it("realtime-slots TC-A12, TC-A13: sửa cụm và ngừng / mở lại cụm, luồng đang mở vẫn nhận", async () => {
    const onA = await listen(url, A(), opened);
    const put = await request(app)
      .put(`/api/admin/venues/${w.venueA.id}`)
      .set("Cookie", w.adminCookie)
      .send({
        name: w.venueA.name,
        slug: w.venueA.slug,
        address: w.venueA.address,
        openTime: "07:00",
        closeTime: w.venueA.closeTime,
      });
    expect(put.status).toBe(200);
    expect(await frames(onA)).toEqual([VENUE]);
    for (const isActive of [false, true]) {
      const res = await request(app)
        .patch(`/api/admin/venues/${w.venueA.id}/status`)
        .set("Cookie", w.adminCookie)
        .send({ isActive });
      expect(res.status).toBe(200);
      await sleep(300);
    }
    expect(await frames(onA)).toEqual([VENUE, VENUE, VENUE]);
  });

  it("realtime-slots TC-A14, TC-A15: thêm sân, sửa sân, ngừng và mở lại sân", async () => {
    const onA = await listen(url, A(), opened);
    const created = await request(app)
      .post(`/api/admin/venues/${w.venueA.id}/courts`)
      .set("Cookie", w.adminCookie)
      .send({ name: "Sân 3", sportId: w.pickleball.id });
    expect(created.status).toBe(201);
    expect(await frames(onA)).toEqual([VENUE]);
    const id = created.body.data.id as number;
    const edit = await request(app)
      .put(`/api/admin/courts/${id}`)
      .set("Cookie", w.adminCookie)
      .send({ name: "Sân 3 mới", sportId: w.pickleball.id });
    expect(edit.status).toBe(200);
    for (const isActive of [false, true]) {
      const res = await request(app)
        .patch(`/api/admin/courts/${id}/status`)
        .set("Cookie", w.adminCookie)
        .send({ isActive });
      expect(res.status).toBe(200);
    }
    await sleep(500);
    expect(await frames(onA)).toEqual([VENUE, VENUE, VENUE, VENUE]);
    await prisma.court.delete({ where: { id } });
  });

  it("realtime-slots TC-A16: ngừng môn phát cho mọi cụm có sân môn đó, kể cả sân đang ngừng", async () => {
    const sport = w.other;
    const extra = await createCourt(w.venueB.id, sport.id, {
      name: "Sân ngừng",
      isActive: false,
      withPrices: false,
    });
    const onA = await listen(url, A(), opened);
    const onB = await listen(url, B(), opened);
    const onOther = await listen(url, w.onlyOther.slug, opened);
    // Môn "other" có sân ở onlyOther (đang hoạt động) và venueB (đang ngừng); venueA không có
    const res = await request(app)
      .patch(`/api/admin/sports/${sport.id}/status`)
      .set("Cookie", w.adminCookie)
      .send({ isActive: false });
    expect(res.status).toBe(200);
    expect(await frames(onB)).toEqual([VENUE]);
    expect(await frames(onOther)).toEqual([VENUE]);
    expect(onA.raw()).not.toContain("event: slots");
    await request(app)
      .patch(`/api/admin/sports/${sport.id}/status`)
      .set("Cookie", w.adminCookie)
      .send({ isActive: true });
    await prisma.court.delete({ where: { id: extra.id } });
  });
});

describe("realtime-slots chi phí truy vấn khi phát", () => {
  it("realtime-slots TC-B17: không người nghe thì publishSlots thêm 0 truy vấn", async () => {
    const ka = await newCustomer();
    const spy = vi.spyOn(prisma.booking, "findMany");
    const created = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(created.status).toBe(201);
    const cancel = await request(app)
      .post(`/api/me/bookings/${created.body.data.id}/cancel`)
      .set("Cookie", ka.cookie);
    expect(cancel.status).toBe(200);
    await sleep(200);
    expect(bookingsRead(spy)).toBe(0);
  });

  it("realtime-slots TC-B18: 50 người nghe thì đúng 1 truy vấn đọc, mọi người nhận cùng một khung", async () => {
    const sinks: (SseSink & { chunks: string[] })[] = [];
    for (let i = 0; i < 50; i++) {
      const chunks: string[] = [];
      const sink = {
        chunks,
        write: (c: string) => (chunks.push(c), true),
        end: () => undefined,
        destroy: () => undefined,
        writableLength: 0,
        writableEnded: false,
        destroyed: false,
      };
      sinks.push(sink);
      publicHub.add(sink, { topic: w.venueA.id, ipKey: `ip-${i}` });
    }
    const spy = vi.spyOn(prisma.booking, "findMany");
    const ka = await newCustomer();
    const res = await postBookingBody(ka.cookie, slotBody(w.a1.id, D, "18:00", "19:00"));
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(sinks.every((s) => s.chunks.length === 1)).toBe(true));
    expect(bookingsRead(spy)).toBe(1);
    expect(new Set(sinks.map((s) => s.chunks[0])).size).toBe(1);
    expect(sinks[0]?.chunks[0]).toBe(`event: slots\ndata: ${DATES(D)}\n\n`);
    publicHub.shutdown();
    publicHub.resetOptions();
  });
});

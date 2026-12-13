import type request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  bookingBody,
  clusterA,
  clusterZ,
  createCustomer,
  postBookingBody,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import {
  NOW,
  S8_DATES,
  createRecurringRow,
  getSeries,
  postRecurring,
  s8,
  seriesBody,
  vn,
} from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// recurring TC-050..TC-056: khối `recurring` của GET /api/me/bookings (design 2.8) và
// GET /api/me/recurring-bookings/:id (design 2.6). Cần MySQL test.

type Item = {
  id: number;
  startAt: string;
  cancellable: boolean;
  recurring: null | {
    id: number;
    index: number;
    weeks: number;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    cancellableCount: number;
  };
};

const itemsOf = (res: request.Response): Item[] => res.body.data as Item[];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Khách mới + chuỗi S8 trên cụm mới (đặt qua API ở "bây giờ" mặc định)
const s8Series = async () => {
  const ka = await createCustomer();
  const a = await clusterA();
  const res = await postRecurring(ka.cookie, s8(a.s1.id));
  expect(res.status).toBe(201);
  return {
    ka,
    a,
    id: res.body.data.id as number,
    sessions: res.body.data.sessions as { id: number }[],
  };
};

describe("6. GET /api/me/bookings – khối recurring", () => {
  it("TC-050: 8 buổi + 1 đơn lẻ → mỗi buổi một phần tử, Buổi k/8, cancellableCount 8; đơn lẻ recurring null", async () => {
    const { ka, a, id } = await s8Series();
    const single = await postBookingBody(ka.cookie, bookingBody(a.s2.id, "2026-11-16", "10:00"));
    expect(single.status).toBe(201);
    const res = await listMine(ka.cookie, { tab: "upcoming" });
    expect(res.status).toBe(200);
    const items = itemsOf(res);
    expect(items).toHaveLength(9);
    expect(items[0]?.id).toBe(single.body.data.id);
    expect(items[0]?.recurring).toBeNull();
    expect(items.slice(1).map((x) => x.recurring?.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(items[3]?.startAt).toBe(`${S8_DATES[2]}T11:00:00.000Z`);
    expect(items[3]?.recurring).toEqual({
      id,
      index: 3,
      weeks: 8,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      cancellableCount: 8,
    });
  });

  it("TC-052: sau khi huỷ lẻ buổi 6, lúc 20:00 23/11: cancellableCount 5 ở mọi buổi, index không đổi", async () => {
    const { ka, sessions } = await s8Series();
    vi.setSystemTime(vn("2026-11-23", "20:00"));
    const cookie = await cookieFor(ka.user);
    expect((await cancelMine(cookie, sessions[5]!.id)).status).toBe(200);

    const up = itemsOf(await listMine(cookie, { tab: "upcoming" }));
    expect(up.map((x) => x.recurring?.index)).toEqual([2, 3, 4, 5, 7, 8]);
    expect(up.every((x) => x.recurring?.cancellableCount === 5)).toBe(true);
    expect(up[0]?.cancellable).toBe(false);
    expect(up[0]?.recurring?.weeks).toBe(8);

    const past = itemsOf(await listMine(cookie, { tab: "past" }));
    expect(past.map((x) => x.recurring?.index)).toEqual([1]);
    const cancelled = itemsOf(await listMine(cookie, { tab: "cancelled" }));
    expect(cancelled.map((x) => x.recurring?.index)).toEqual([6]);
  });

  it("TC-053: biên 24 giờ so tới mili giây (7 rồi 6); chuỗi 00:00 Thứ Tư → index 1, 2, 3", async () => {
    const { ka } = await s8Series();
    vi.setSystemTime(vn("2026-11-23", "18:00:00.000"));
    let cookie = await cookieFor(ka.user);
    let up = itemsOf(await listMine(cookie, { tab: "upcoming" }));
    expect(up[0]?.recurring?.cancellableCount).toBe(7);
    vi.setSystemTime(vn("2026-11-23", "18:00:00.001"));
    cookie = await cookieFor(ka.user);
    up = itemsOf(await listMine(cookie, { tab: "upcoming" }));
    expect(up[0]?.recurring?.cancellableCount).toBe(6);

    vi.setSystemTime(NOW);
    const kz = await createCustomer();
    const { court } = await clusterZ();
    expect(
      (await postRecurring(kz.cookie, seriesBody(court.id, "2026-11-18", "00:00", 60, 3))).status,
    ).toBe(201);
    const zs = itemsOf(await listMine(kz.cookie, { tab: "upcoming" }));
    expect(zs.map((x) => x.recurring?.index)).toEqual([1, 2, 3]);
    expect(zs[0]?.recurring?.dayOfWeek).toBe(3);
  });
});

describe("7. GET /api/me/recurring-bookings/:id", () => {
  it("TC-055: 200 RecurringView; huỷ lẻ → 3150000 / ACTIVE; huỷ hết → CANCELLED; đã qua → ENDED", async () => {
    const { ka, id, sessions } = await s8Series();
    const res = await getSeries(ka.cookie, id);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data).toMatchObject({
      id,
      status: "ACTIVE",
      totalPrice: "3600000",
      cancellableCount: 8,
    });
    expect(res.body.meta).toEqual({ serverTime: NOW.toISOString() });
    expect(res.body.data.sessions.map((s: { startAt: string }) => s.startAt)).toEqual(
      S8_DATES.map((d) => `${d}T11:00:00.000Z`),
    );
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("userId");
    expect(text).not.toContain("createdAt");

    vi.setSystemTime(vn("2026-11-23", "20:00"));
    const cookie = await cookieFor(ka.user);
    expect((await cancelMine(cookie, sessions[5]!.id)).status).toBe(200);
    const partial = await getSeries(cookie, id);
    expect(partial.body.data).toMatchObject({
      status: "ACTIVE",
      totalPrice: "3150000",
      cancellableCount: 5,
    });
    const s2 = partial.body.data.sessions[1];
    expect(s2).toMatchObject({ cancellable: false, cancelDeadline: "2026-11-23T11:00:00.000Z" });

    vi.setSystemTime(NOW);
    const kb = await createCustomer();
    const b = await clusterA();
    const allCancelled = await createRecurringRow({
      userId: kb.user.id,
      courtId: b.s1.id,
      date: "2026-11-24",
      start: "18:00",
      weeks: 3,
      statuses: [BookingStatus.CANCELLED, BookingStatus.CANCELLED, BookingStatus.CANCELLED],
    });
    const c = await getSeries(kb.cookie, allCancelled.series.id);
    expect(c.body.data).toMatchObject({
      status: "CANCELLED",
      totalPrice: "0",
      cancellableCount: 0,
    });
    const ended = await createRecurringRow({
      userId: kb.user.id,
      courtId: b.s1.id,
      date: "2026-10-27",
      start: "18:00",
      weeks: 2,
    });
    const e = await getSeries(kb.cookie, ended.series.id);
    expect(e.body.data).toMatchObject({
      status: "ENDED",
      cancellableCount: 0,
      endDate: "2026-11-03",
    });
  });

  it("TC-056: chuỗi người khác = không tồn tại (404 giống hệt); NV, QL 403; không cookie 401; id sai 400", async () => {
    const { id } = await s8Series();
    const kb = await createCustomer();
    const other = await getSeries(kb.cookie, id);
    const missing = await getSeries(kb.cookie, 2147483647);
    expect(other.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(other.body).toEqual({
      error: { code: "NOT_FOUND", message: "Không tìm thấy chuỗi định kỳ" },
    });
    for (const role of [Role.STAFF, Role.ADMIN]) {
      const u = await createCustomer({ role });
      expect((await getSeries(u.cookie, id)).status).toBe(403);
    }
    expect((await getSeries(undefined, id)).status).toBe(401);
    for (const bad of ["abc", "0", "-1", "1.5", "2147483648"]) {
      const res = await getSeries(kb.cookie, bad);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toBe("Mã không hợp lệ");
    }
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { rowOf } from "../../../test/adminBookingFixtures";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cancelMine, listMine } from "../../../test/meFixtures";
import {
  CD,
  CS,
  CUSTOMER_KEYS,
  DAY,
  LOGIN,
  ME,
  MISSING_ID,
  N0,
  type PeopleWorld,
  REASON,
  accountOf,
  deactivateBody,
  detailsOf,
  loginAs,
  mkB,
  mkKB6,
  mkSeries,
  peopleWorld,
  person,
  plus,
  vn,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, cookieFor, uid } from "../../../test/venueFixtures";

// people PATCH /api/admin/customers/:id/status (test-cases mục 8): TC-055..TC-064, TC-083.

let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const kbWithSet = async () => {
  const kb = await person(Role.CUSTOMER, `KB ${uid()}`, { phone: "0987000222" });
  const set = await mkKB6(w, kb.user.id);
  return { kb, set };
};
const noiseIds = (set: Awaited<ReturnType<typeof mkKB6>>) =>
  Object.values(set.noise).map((b) => b.id);
const rows = (ids: number[]) => Promise.all(ids.map(rowOf));

describe("people TC-055, TC-059, TC-062, TC-083: ngừng + huỷ 6 đơn, mở lại", () => {
  it("ngừng kèm huỷ → 6 đơn huỷ đúng thông tin; nhiễu không đổi; phiên chết; mở lại; số liệu sau huỷ", async () => {
    const { kb, set } = await kbWithSet();
    const kaFuture = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-26", "10:00"),
    });
    const kbCookie = await loginAs(kb.user.email);
    const before = await accountOf(kb.user.id);
    const noiseBefore = await rows([...noiseIds(set), kaFuture.id]);

    // TC-083: người thao tác chỉ lấy từ phiên (query / header bị bỏ qua)
    const res = await CS(w.QL.cookie, kb.user.id, deactivateBody({ reason: `  ${REASON}  ` }))
      .query({ adminId: w.QL2.user.id })
      .set("X-User-Id", String(w.QL2.user.id));
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(["cancelledCount", "customer"]);
    expect(res.body.data.cancelledCount).toBe(6);
    expect(Object.keys(res.body.data.customer).sort()).toEqual(CUSTOMER_KEYS);
    expect(res.body.data.customer).toMatchObject({ id: kb.user.id, isActive: false });
    expect(res.body.data.customer.stats.upcomingCount).toBe(0);

    for (const r of await rows(set.upcomingIds)) {
      expect(r).toMatchObject({
        status: BookingStatus.CANCELLED,
        cancelledAt: N0,
        cancelledBy: CancelActor.ADMIN,
        cancelledById: w.QL.user.id,
        cancelReason: REASON,
      });
    }
    expect(await rows([...noiseIds(set), kaFuture.id])).toEqual(noiseBefore);
    expect(await prisma.recurringBooking.count({ where: { id: set.series.series.id } })).toBe(1);
    const after = await accountOf(kb.user.id);
    expect(after.isActive).toBe(false);
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    expect((await ME(kbCookie)).status).toBe(401);

    // TC-062: số liệu, khung trống, khách khác đặt được
    const detail = (await CD(w.QL.cookie, kb.user.id)).body.data.stats;
    expect(detail).toMatchObject({ upcomingCount: 0, cancelledCount: 7, activeSeriesCount: 0 });
    const ka = await postBookingBody(w.KA.cookie, bookingBody(w.A1.id, "2026-11-26", "06:00", 90));
    expect(ka.status).toBe(201);

    // TC-059: mở lại
    const on = await CS(w.QL.cookie, kb.user.id, { isActive: true });
    expect(on.status).toBe(200);
    expect(on.body.data).toMatchObject({ customer: { isActive: true }, cancelledCount: 0 });
    expect((await accountOf(kb.user.id)).tokenVersion).toBe(after.tokenVersion);
    for (const r of await rows(set.upcomingIds)) expect(r.status).toBe(BookingStatus.CANCELLED);
    expect((await ME(kbCookie)).status).toBe(401);
    const fresh = await loginAs(kb.user.email);
    const mine = await listMine(fresh, { tab: "cancelled" });
    const admins = (mine.body.data as Array<{ cancelledBy: string; cancelReason: string }>).filter(
      (b) => b.cancelledBy === "ADMIN",
    );
    expect(admins).toHaveLength(6);
    for (const b of admins) expect(b.cancelReason).toBe(REASON);
  });
});

describe("people TC-056, TC-064: không huỷ", () => {
  it("people TC-056: { isActive: false } / cancelUpcoming false → cancelledCount 0, đơn không đổi", async () => {
    for (const body of [{ isActive: false }, { isActive: false, cancelUpcoming: false }]) {
      const { kb, set } = await kbWithSet();
      const before = await rows(set.upcomingIds);
      const tv = (await accountOf(kb.user.id)).tokenVersion;
      const res = await CS(w.QL.cookie, kb.user.id, body);
      expect(res.status).toBe(200);
      expect(res.body.data.cancelledCount).toBe(0);
      expect(res.body.data.customer.isActive).toBe(false);
      expect(await rows(set.upcomingIds)).toEqual(before);
      expect((await accountOf(kb.user.id)).tokenVersion).toBe(tv + 1);
    }
  });

  it("people TC-064: reason hợp lệ không kèm huỷ → bỏ qua, không lưu", async () => {
    for (const body of [
      { isActive: false, reason: REASON },
      { isActive: false, cancelUpcoming: false, reason: REASON },
    ]) {
      const { kb, set } = await kbWithSet();
      const before = await rows(set.upcomingIds);
      const res = await CS(w.QL.cookie, kb.user.id, body);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ customer: { isActive: false }, cancelledCount: 0 });
      expect(await rows(set.upcomingIds)).toEqual(before);
      expect(
        await prisma.booking.count({ where: { userId: kb.user.id, cancelReason: REASON } }),
      ).toBe(0);
    }
    const kn = await person(Role.CUSTOMER, `KN64 ${uid()}`, { isActive: false });
    const old = await mkB({
      userId: kn.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-30", "09:00"),
      status: BookingStatus.CANCELLED,
      cancelReason: "lý do cũ",
    });
    const before = await rowOf(old.id);
    const res = await CS(w.QL.cookie, kn.user.id, { isActive: true, reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ customer: { isActive: true }, cancelledCount: 0 });
    expect(await rowOf(old.id)).toEqual(before);
  });
});

describe("people TC-057, TC-058: lý do, refine", () => {
  it("people TC-057: lý do sai → 400 field reason; tài khoản, đơn không đổi; biên 5 / 300 → 200", async () => {
    const { kb, set } = await kbWithSet();
    const acc = await accountOf(kb.user.id);
    const before = await rows(set.upcomingIds);
    const bad: Array<[unknown, string]> = [
      [undefined, "Lý do huỷ cần từ 5 đến 300 ký tự"],
      ["", "Lý do huỷ cần từ 5 đến 300 ký tự"],
      ["abcd", "Lý do huỷ cần từ 5 đến 300 ký tự"],
      ["x".repeat(301), "Lý do huỷ cần từ 5 đến 300 ký tự"],
      ["abcde\u0000", "Lý do huỷ chứa ký tự không hợp lệ"],
      ["abcde￿", "Lý do huỷ chứa ký tự không hợp lệ"],
    ];
    for (const [reason, message] of bad) {
      const body =
        reason === undefined
          ? { isActive: false, cancelUpcoming: true }
          : deactivateBody({ reason });
      const res = await CS(w.QL.cookie, kb.user.id, body);
      expect(res.status).toBe(400);
      expect(detailsOf(res)).toContainEqual({ field: "reason", message });
    }
    expect(await accountOf(kb.user.id)).toEqual(acc);
    expect(await rows(set.upcomingIds)).toEqual(before);
    for (const reason of ["abcde", "x".repeat(300), "dòng 1\ndòng\t2"]) {
      const k = await kbWithSet();
      const res = await CS(w.QL.cookie, k.kb.user.id, deactivateBody({ reason }));
      expect(res.status).toBe(200);
      if (reason.startsWith("dòng")) {
        expect((await rowOf(k.set.upcomingIds[0]!)).cancelReason).toBe("dòng 1 dòng 2");
      }
    }
  });

  it("people TC-058: mở kèm huỷ / không phải boolean / reason thừa sai định dạng → 400, không đổi", async () => {
    const kn = await person(Role.CUSTOMER, `KN58 ${uid()}`, { isActive: false });
    const knFuture = await mkB({
      userId: kn.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-29", "09:00"),
    });
    const knAcc = await accountOf(kn.user.id);
    const a = await CS(w.QL.cookie, kn.user.id, {
      isActive: true,
      cancelUpcoming: true,
      reason: REASON,
    });
    expect(a.status).toBe(400);
    expect(detailsOf(a)).toEqual([
      { field: "cancelUpcoming", message: "Chỉ huỷ đơn khi ngừng hoạt động" },
    ]);
    for (const v of ["true", 1]) {
      const r = await CS(w.QL.cookie, kn.user.id, {
        isActive: false,
        cancelUpcoming: v,
        reason: REASON,
      });
      expect(r.status).toBe(400);
    }
    expect(await accountOf(kn.user.id)).toEqual(knAcc);
    expect((await rowOf(knFuture.id)).status).toBe(BookingStatus.CONFIRMED);

    const { kb, set } = await kbWithSet();
    const kbAcc = await accountOf(kb.user.id);
    for (const body of [
      { isActive: false, reason: "abc" },
      { isActive: false, cancelUpcoming: false, reason: "x".repeat(301) },
    ]) {
      const r = await CS(w.QL.cookie, kb.user.id, body);
      expect(r.status).toBe(400);
      expect(detailsOf(r)[0]?.field).toBe("reason");
    }
    const e3 = await CS(w.QL.cookie, kn.user.id, { isActive: true, reason: "a\u0000bcde" });
    expect(e3.status).toBe(400);
    expect(await accountOf(kb.user.id)).toEqual(kbAcc);
    expect(await accountOf(kn.user.id)).toEqual(knAcc);
    expect((await rowOf(set.upcomingIds[0]!)).status).toBe(BookingStatus.CONFIRMED);
    // (d) mở lại với cancelUpcoming false → 200
    expect(
      (await CS(w.QL.cookie, kn.user.id, { isActive: true, cancelUpcoming: false })).status,
    ).toBe(200);
  });
});

describe("people TC-060, TC-061, TC-063", () => {
  it("people TC-060: 404 cho Quản lý / NV / không tồn tại; 409 rollback cả transaction", async () => {
    for (const id of [w.QL.user.id, w.QL2.user.id, w.NV1.user.id, MISSING_ID]) {
      const res = await CS(w.QL.cookie, id, deactivateBody());
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: "CUSTOMER_NOT_FOUND", message: "Không tìm thấy khách hàng" },
      });
    }
    const kn = await person(Role.CUSTOMER, `KN60 ${uid()}`, { isActive: false });
    const f = await mkB({
      userId: kn.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-29", "09:00"),
    });
    const acc = await accountOf(kn.user.id);
    const r = await CS(w.QL.cookie, kn.user.id, deactivateBody());
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("ACCOUNT_STATUS_CHANGED");
    expect((await rowOf(f.id)).status).toBe(BookingStatus.CONFIRMED);
    expect(await accountOf(kn.user.id)).toEqual(acc);
    const ka = await CS(w.QL.cookie, w.KA.user.id, { isActive: true });
    expect(ka.status).toBe(409);
  });

  it("people TC-061: 60 đơn (gồm 2 chuỗi) → cancelledCount 60, thông tin đơn giữ nguyên", async () => {
    const k = await person(Role.CUSTOMER, `K61 ${uid()}`);
    await mkSeries({
      userId: k.user.id,
      courtId: w.B1.id,
      date: "2026-12-01",
      start: "06:00",
      weeks: 5,
    });
    await mkSeries({
      userId: k.user.id,
      courtId: w.B1.id,
      date: "2026-12-02",
      start: "06:00",
      weeks: 5,
    });
    for (let i = 0; i < 50; i++) {
      await mkB({ userId: k.user.id, courtId: w.A2.id, startAt: plus(N0, (i + 2) * DAY) });
    }
    const before = await prisma.booking.findMany({
      where: { userId: k.user.id },
      select: { id: true, userId: true, totalPrice: true, recurringId: true, startAt: true },
      orderBy: { id: "asc" },
    });
    expect(before).toHaveLength(60);
    const res = await CS(w.QL.cookie, k.user.id, deactivateBody());
    expect(res.status).toBe(200);
    expect(res.body.data.cancelledCount).toBe(60);
    const after = await prisma.booking.findMany({
      where: { userId: k.user.id },
      select: { id: true, userId: true, totalPrice: true, recurringId: true, startAt: true },
      orderBy: { id: "asc" },
    });
    expect(after).toEqual(before);
  });

  it("people TC-063: cancelUpcoming khi 0 đơn sắp tới → 200 cancelledCount 0; thiếu reason → 400; khách vừa tự huỷ", async () => {
    const ke = await person(Role.CUSTOMER, `KE ${uid()}`);
    const { CONFIRMED, CANCELLED, CHECKED_IN } = BookingStatus;
    const mk = (startAt: Date, status: BookingStatus) =>
      mkB({ userId: ke.user.id, courtId: w.A1.id, startAt, status });
    const ids = [
      (await mk(vn("2026-11-20", "08:00"), CONFIRMED)).id,
      (await mk(vn("2026-11-30", "08:00"), CANCELLED)).id,
      (await mk(plus(N0, 20 * 60_000), CHECKED_IN)).id,
      (await mk(N0, CONFIRMED)).id,
    ];
    const before = await rows(ids);
    const acc = await accountOf(ke.user.id);
    const b = await CS(w.QL.cookie, ke.user.id, { isActive: false, cancelUpcoming: true });
    expect(b.status).toBe(400);
    expect(detailsOf(b)[0]?.field).toBe("reason");
    expect(await accountOf(ke.user.id)).toEqual(acc);
    const a = await CS(w.QL.cookie, ke.user.id, deactivateBody());
    expect(a.status).toBe(200);
    expect(a.body.data).toMatchObject({ customer: { isActive: false }, cancelledCount: 0 });
    expect((await accountOf(ke.user.id)).tokenVersion).toBe(acc.tokenVersion + 1);
    expect(await rows(ids)).toEqual(before);

    // (c) khách tự huỷ đơn duy nhất trước khi Quản lý bấm
    const kf = await person(Role.CUSTOMER, `KF ${uid()}`);
    const d = await mkB({
      userId: kf.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-30", "18:00"),
    });
    expect((await CD(w.QL.cookie, kf.user.id)).body.data.stats.upcomingCount).toBe(1);
    expect((await cancelMine(await cookieFor(kf.user), d.id)).status).toBe(200);
    const mineRow = await rowOf(d.id);
    const c = await CS(w.QL.cookie, kf.user.id, deactivateBody());
    expect(c.status).toBe(200);
    expect(c.body.data.cancelledCount).toBe(0);
    expect(await rowOf(d.id)).toEqual(mineRow);
    expect(mineRow.cancelledBy).toBe(CancelActor.CUSTOMER);
    expect((await LOGIN(kf.user.email)).status).toBe(403);
  });
});

import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  bookingBody,
  clusterA,
  clusterN,
  createCustomer,
  postBookingBody,
  seedUpcoming,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  HOUR,
  MINUTE,
  NOW,
  cancelMine,
  listMine,
  mkRow,
  plus,
  rowOf,
  vn,
} from "../../../test/meFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createVenue,
} from "../../../test/venueFixtures";

// my-account: GET /api/me/bookings và POST /api/me/bookings/:id/cancel (test-cases mục 1–4, 11).
// TC-001..TC-004, TC-010..TC-018, TC-020..TC-029, TC-035..TC-038, TC-100. Cần MySQL test.
// "Bây giờ" = 18:00:00.000 Thứ Sáu 13/11/2026 giờ VN (chỉ giả Date).

const { CONFIRMED, PENDING, CHECKED_IN, CANCELLED } = BookingStatus;
const SECRET = process.env["JWT_SECRET"] ?? "";

const EXPIRED = {
  error: { code: "SESSION_EXPIRED", message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" },
};
const UNAUTHORIZED = { error: { code: "UNAUTHORIZED", message: "Bạn cần đăng nhập" } };
const FORBIDDEN = {
  error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
};
const NOT_FOUND = { error: { code: "NOT_FOUND", message: "Không tìm thấy đơn" } };
const ALREADY = {
  error: { code: "BOOKING_ALREADY_CANCELLED", message: "Đơn này đã được huỷ trước đó" },
};
const NOT_CANCELLABLE = {
  error: { code: "BOOKING_NOT_CANCELLABLE", message: "Đơn này không thể huỷ" },
};
const DEADLINE = {
  error: { code: "CANCEL_DEADLINE_PASSED", message: "Chỉ huỷ được trước giờ chơi 24 giờ" },
};

const ITEM_KEYS = [
  "cancelDeadline",
  "cancelReason",
  "cancellable",
  "cancelledAt",
  "cancelledBy",
  "court",
  "endAt",
  "id",
  "recurring",
  "rescheduledFrom",
  "startAt",
  "status",
  "totalPrice",
  "venue",
];

type Item = {
  id: number;
  startAt: string;
  endAt: string;
  status: string;
  cancellable: boolean;
  cancelDeadline: string | null;
  cancelledAt: string | null;
  totalPrice: string;
  venue: { isActive: boolean };
};
const idsOf = (res: request.Response): number[] => (res.body.data as Item[]).map((x) => x.id);
const itemOf = (res: request.Response, id: number): Item | undefined =>
  (res.body.data as Item[]).find((x) => x.id === id);

let A: Awaited<ReturnType<typeof clusterA>>;

const setNow = (d: Date) => vi.setSystemTime(d);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  setNow(NOW);
  A = await clusterA();
});

beforeEach(() => {
  setNow(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// ---------------------------------------------------------------------------------------------
describe("GET /api/me/bookings – quyền và tham số", () => {
  it("TC-001: không cookie / cookie hỏng / hết hạn / user đã xoá → 401, có no-store", async () => {
    const none = await listMine(undefined);
    expect(none.status).toBe(401);
    expect(none.body).toEqual(UNAUTHORIZED);
    expect(none.get("Cache-Control")).toBe("no-store");

    const broken = await listMine("access_token=abc");
    expect(broken.status).toBe(401);
    expect(broken.body).toEqual(EXPIRED);
    expect(broken.get("Cache-Control")).toBe("no-store");

    const ka = await createCustomer();
    const t = Math.floor(NOW.getTime() / 1000);
    const expired = jwt.sign(
      { sub: String(ka.user.id), role: "CUSTOMER", tv: 0, iat: t - 100, exp: t - 1 },
      SECRET,
      { algorithm: "HS256" },
    );
    const exp = await listMine(`access_token=${expired}`);
    expect(exp.status).toBe(401);
    expect(exp.body).toEqual(EXPIRED);

    const gone = await createCustomer();
    await prisma.user.delete({ where: { id: gone.user.id } });
    const deleted = await listMine(gone.cookie);
    expect(deleted.status).toBe(401);
    expect(deleted.body).toEqual(EXPIRED);
  });

  it("TC-002: Nhân viên, Quản lý → 403 (vai trò kiểm trước validate), no-store", async () => {
    for (const role of [Role.STAFF, Role.ADMIN]) {
      const { cookie } = await createCustomer({ role });
      for (const query of [{}, { tab: "abc", page: "0" }]) {
        const res = await listMine(cookie, query);
        expect(res.status).toBe(403);
        expect(res.body).toEqual(FORBIDDEN);
        expect(res.get("Cache-Control")).toBe("no-store");
      }
    }
  });

  it("TC-003: tab / page sai → 400 theo ô; mặc định; 01; 1000", async () => {
    const { cookie } = await createCustomer();
    const bad = async (qs: string, field: string, message: string) => {
      const res = await request(app).get(`/api/me/bookings?${qs}`).set("Cookie", cookie);
      expect(res.status, qs).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details, qs).toEqual([{ field, message }]);
    };
    for (const qs of ["tab=abc", "tab=UPCOMING", "tab=", "tab=upcoming&tab=past"]) {
      await bad(qs, "tab", "Tab không hợp lệ");
    }
    for (const qs of [
      "page=0",
      "page=-1",
      "page=1.5",
      "page=abc",
      "page=1e1",
      "page=%201",
      "page=",
      "page=1001",
      "page=1&page=2",
    ]) {
      await bad(qs, "page", "Trang không hợp lệ");
    }

    const def = await listMine(cookie);
    expect(def.status).toBe(200);
    expect(def.body.meta).toMatchObject({ tab: "upcoming", page: 1 });
    expect((await listMine(cookie, { page: "01" })).body.meta.page).toBe(1);
    const p1000 = await listMine(cookie, { page: "1000" });
    expect(p1000.status).toBe(200);
    expect(p1000.body.meta.page).toBe(1);
  });

  it("TC-004: không nhận userId / status – chỉ đơn của chính mình, không lộ dữ liệu khách khác", async () => {
    const ka = await createCustomer({ name: "Khách An", phone: "0911111111" });
    const kb = await createCustomer({ name: "Khách Bình Riêng", phone: "0922222222" });
    const mine = [
      await mkRow({ userId: ka.user.id, courtId: A.s1.id, startAt: vn("2026-11-15", "18:00") }),
      await mkRow({ userId: ka.user.id, courtId: A.s1.id, startAt: vn("2026-11-10", "18:00") }),
      await mkRow({
        userId: ka.user.id,
        courtId: A.s1.id,
        startAt: vn("2026-11-16", "18:00"),
        status: CANCELLED,
      }),
    ];
    const theirs = [
      await mkRow({ userId: kb.user.id, courtId: A.s2.id, startAt: vn("2026-11-15", "18:00") }),
      await mkRow({ userId: kb.user.id, courtId: A.s2.id, startAt: vn("2026-11-10", "18:00") }),
      await mkRow({
        userId: kb.user.id,
        courtId: A.s2.id,
        startAt: vn("2026-11-16", "18:00"),
        status: CANCELLED,
      }),
    ];
    const res = await listMine(ka.cookie, {
      userId: kb.user.id,
      status: "CANCELLED",
      tab: "upcoming",
    });
    expect(res.status).toBe(200);
    expect(idsOf(res)).toEqual([mine[0]!.id]);
    const text = JSON.stringify(res.body);
    for (const r of theirs) expect(idsOf(res)).not.toContain(r.id);
    expect(text).not.toContain(kb.user.email);
    expect(text).not.toContain("Khách Bình Riêng");
    expect(text).not.toContain("0922222222");
    expect(text).not.toContain(ka.user.email);
  });
});

// ---------------------------------------------------------------------------------------------
describe("GET /api/me/bookings – tab, sắp xếp, phân trang, dữ liệu", () => {
  it("TC-010: phân loại 3 tab (đang diễn ra, endAt = now, startAt = now, 240 phút, CONFIRMED đã qua)", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer();
    const u = ka.user.id;
    const c = A.s1.id;
    const a = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-14", "18:00") });
    const b = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-13", "17:30") });
    const cc = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-13", "17:00") });
    const d = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-13", "18:00"),
      status: PENDING,
    });
    const e = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-12", "18:00"),
      status: CHECKED_IN,
    });
    const f = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-10", "18:00") });
    const g = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-13", "17:30"),
      status: CHECKED_IN,
    });
    const h = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-15", "18:00"),
      status: CANCELLED,
    });
    const i = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-01", "18:00"),
      status: CANCELLED,
    });
    const j = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-13", "14:30"),
      minutes: 240,
    });
    const k = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-13", "14:00"),
      minutes: 240,
    });
    await mkRow({ userId: kb.user.id, courtId: c, startAt: vn("2026-11-14", "18:00") });

    const up = await listMine(ka.cookie, { tab: "upcoming" });
    const past = await listMine(ka.cookie, { tab: "past" });
    const can = await listMine(ka.cookie, { tab: "cancelled" });
    expect(idsOf(up)).toEqual([j.id, b.id, g.id, d.id, a.id]);
    expect(idsOf(past)).toEqual([cc.id, k.id, e.id, f.id]);
    expect(idsOf(can)).toEqual([h.id, i.id]);
    expect(up.body.meta.total).toBe(5);
    expect(past.body.meta.total).toBe(4);
    expect(can.body.meta.total).toBe(2);
    expect(itemOf(past, f.id)?.status).toBe("CONFIRMED");
  });

  it("TC-011: đơn 23:00–24:00 – 23:59:59.999 ở upcoming; 00:00:00.000 hôm sau ở past", async () => {
    const n = await clusterN();
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: n.court.id,
      startAt: vn("2026-11-13", "23:00"),
    });
    setNow(vn("2026-11-13", "23:59:59.999"));
    const up = await listMine(ka.cookie, { tab: "upcoming" });
    expect(idsOf(up)).toEqual([row.id]);
    expect(itemOf(up, row.id)?.endAt).toBe("2026-11-13T17:00:00.000Z");
    setNow(vn("2026-11-14", "00:00"));
    expect(idsOf(await listMine(ka.cookie, { tab: "upcoming" }))).toEqual([]);
    expect(idsOf(await listMine(ka.cookie, { tab: "past" }))).toEqual([row.id]);
  });

  it("TC-012: sắp xếp có khoá phụ id; tab cancelled theo startAt, không theo cancelledAt", async () => {
    const ka = await createCustomer();
    const u = ka.user.id;
    // upcoming: Sân 2 tạo trước (id nhỏ hơn), cùng startAt với Sân 1
    const up2 = await mkRow({ userId: u, courtId: A.s2.id, startAt: vn("2026-11-14", "18:00") });
    const up1 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-14", "18:00") });
    const up16 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-16", "18:00") });
    const up15 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-15", "18:00") });
    // past
    const p2 = await mkRow({ userId: u, courtId: A.s2.id, startAt: vn("2026-11-12", "18:00") });
    const p1 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-12", "18:00") });
    const p10 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-10", "18:00") });
    const p11 = await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-11", "18:00") });
    // cancelled: cancelledAt ngược với startAt
    const cx = (startAt: Date, cancelledAt: Date, courtId = A.s1.id) =>
      mkRow({ userId: u, courtId, startAt, status: CANCELLED, cancelledAt });
    const c20 = await cx(vn("2026-11-20", "18:00"), vn("2026-11-01", "08:00"));
    const c18b = await cx(vn("2026-11-18", "18:00"), vn("2026-11-03", "08:00"), A.s2.id);
    const c18a = await cx(vn("2026-11-18", "18:00"), vn("2026-11-04", "08:00"));
    const c17 = await cx(vn("2026-11-17", "18:00"), vn("2026-11-09", "08:00"));

    expect(idsOf(await listMine(ka.cookie, { tab: "upcoming" }))).toEqual([
      up2.id,
      up1.id,
      up15.id,
      up16.id,
    ]);
    expect(idsOf(await listMine(ka.cookie, { tab: "past" }))).toEqual([
      p1.id,
      p2.id,
      p11.id,
      p10.id,
    ]);
    expect(idsOf(await listMine(ka.cookie, { tab: "cancelled" }))).toEqual([
      c20.id,
      c18a.id,
      c18b.id,
      c17.id,
    ]);
  });

  it("TC-013: 23 đơn past – 10/10/3, đủ không trùng, trang vượt kẹp về 3; khách không có đơn", async () => {
    const ka = await createCustomer();
    const rows = [];
    for (let i = 0; i < 23; i++) {
      // Đơn thứ 9, 10, 11 (vắt qua ranh trang 1/2) cùng startAt
      const offset = i >= 9 && i <= 11 ? 12 : i + 2;
      rows.push(
        await mkRow({
          userId: ka.user.id,
          courtId: A.s1.id,
          startAt: plus(NOW, -offset * HOUR),
        }),
      );
    }
    const expected = [...rows]
      .sort((x, y) => y.startAt.getTime() - x.startAt.getTime() || y.id - x.id)
      .map((r) => r.id);

    const pages = [];
    for (const page of [1, 2, 3]) {
      const res = await listMine(ka.cookie, { tab: "past", page: String(page) });
      expect(res.status).toBe(200);
      expect(res.body.meta).toEqual({
        tab: "past",
        page,
        pageSize: 10,
        total: 23,
        totalPages: 3,
        serverTime: NOW.toISOString(),
      });
      pages.push(idsOf(res));
    }
    expect(pages.map((p) => p.length)).toEqual([10, 10, 3]);
    expect(pages.flat()).toEqual(expected);
    expect(new Set(pages.flat()).size).toBe(23);
    for (const page of ["4", "1000"]) {
      const res = await listMine(ka.cookie, { tab: "past", page });
      expect(res.body.meta.page).toBe(3);
      expect(idsOf(res)).toEqual(pages[2]);
    }

    const kb = await createCustomer();
    for (const page of ["1", "5"]) {
      const res = await listMine(kb.cookie, { tab: "past", page });
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toMatchObject({ total: 0, page: 1, totalPages: 0 });
    }
  });

  it("TC-014: 10 đơn chưa bắt đầu + 1 đang diễn ra → upcoming 11 / 2 trang; vẫn 422 khi đặt thêm (TL-12)", async () => {
    const ka = await createCustomer();
    await seedUpcoming(ka.user.id, 10, "2026-11-16");
    const ongoing = await mkRow({
      userId: ka.user.id,
      courtId: A.s2.id,
      startAt: vn("2026-11-13", "17:30"),
    });
    const res = await listMine(ka.cookie);
    expect(res.body.meta).toMatchObject({ total: 11, totalPages: 2 });
    expect(idsOf(res)[0]).toBe(ongoing.id);
    const book = await postBookingBody(ka.cookie, bookingBody(A.s1.id, "2026-11-14", "10:00"));
    expect(book.status).toBe(422);
    expect(book.body.error.code).toBe("BOOKING_LIMIT_REACHED");
  });

  it("TC-015: đúng tập khoá, không lộ cột thừa, tiền là chuỗi, thời điểm ISO UTC", async () => {
    const ka = await createCustomer({ name: "Khách Kín", phone: "0933333333" });
    const recurring = await prisma.recurringBooking.create({
      data: {
        userId: ka.user.id,
        courtId: A.s1.id,
        dayOfWeek: 6,
        startTime: "18:00",
        endTime: "19:00",
        startDate: new Date("2026-11-14T00:00:00.000Z"),
        weeks: 1,
      },
    });
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-14", "18:00"),
      recurringId: recurring.id,
    });
    const res = await listMine(ka.cookie);
    expect(res.status).toBe(200);
    const item = res.body.data[0];
    expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);
    expect(Object.keys(item.court).sort()).toEqual(["id", "name", "sport"]);
    expect(Object.keys(item.court.sport).sort()).toEqual(["id", "name"]);
    expect(Object.keys(item.venue).sort()).toEqual(["address", "id", "isActive", "name", "slug"]);
    // recurring TC-051 (design recurring-booking 2.8): khối `recurring` đúng tập khoá, không userId
    expect(Object.keys(item.recurring).sort()).toEqual([
      "cancellableCount",
      "dayOfWeek",
      "endTime",
      "id",
      "index",
      "startTime",
      "weeks",
    ]);
    expect(item.recurring).toEqual({
      id: recurring.id,
      index: 1,
      weeks: 1,
      dayOfWeek: 6,
      startTime: "18:00",
      endTime: "19:00",
      cancellableCount: 1,
    });
    expect(item).toMatchObject({
      id: row.id,
      totalPrice: "300000",
      startAt: "2026-11-14T11:00:00.000Z",
      endAt: "2026-11-14T12:00:00.000Z",
      status: "CONFIRMED",
      cancelledAt: null,
      court: { id: A.s1.id, name: "Sân 1", sport: { id: A.pickleball.id } },
      venue: { id: A.venue.id, slug: A.venue.slug, isActive: true },
    });
    const text = JSON.stringify(res.body);
    for (const word of [
      "userId",
      "recurringId",
      "startDate",
      "createdAt",
      "updatedAt",
      // admin-bookings 2.8: cancelledBy / cancelReason được trả; id người huỷ thì không
      "cancelledById",
      "passwordHash",
      "tokenVersion",
      ka.user.email,
      "0933333333",
      "Khách Kín",
    ]) {
      expect(text).not.toContain(word);
    }
  });

  it("TC-016: cancellable / cancelDeadline; biên mili giây; cancellable ⇔ huỷ được ở cùng now", async () => {
    const ka = await createCustomer();
    const u = ka.user.id;
    const c = A.s1.id;
    const a = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-14", "18:00") });
    const b = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-14", "17:30") });
    const cc = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-15", "18:00"),
      status: PENDING,
    });
    const d = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-15", "19:00"),
      status: CHECKED_IN,
    });
    const e = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-13", "17:30") });
    const f = await mkRow({ userId: u, courtId: c, startAt: vn("2026-11-12", "18:00") });
    const g = await mkRow({
      userId: u,
      courtId: c,
      startAt: vn("2026-11-16", "18:00"),
      status: CANCELLED,
    });

    const all = async () => {
      const items: Item[] = [];
      for (const tab of ["upcoming", "past", "cancelled"]) {
        items.push(...((await listMine(ka.cookie, { tab })).body.data as Item[]));
      }
      return new Map(items.map((x) => [x.id, x]));
    };
    const deadline = (r: { startAt: Date }) =>
      new Date(r.startAt.getTime() - 24 * HOUR).toISOString();

    const m = await all();
    expect(m.get(a.id)).toMatchObject({
      cancellable: true,
      cancelDeadline: "2026-11-13T11:00:00.000Z",
    });
    expect(m.get(b.id)).toMatchObject({
      cancellable: false,
      cancelDeadline: "2026-11-13T10:30:00.000Z",
    });
    expect(m.get(cc.id)?.cancellable).toBe(true);
    for (const r of [d, e, f]) {
      expect(m.get(r.id)).toMatchObject({ cancellable: false, cancelDeadline: deadline(r) });
    }
    expect(m.get(g.id)).toMatchObject({ cancellable: false, cancelDeadline: null });

    for (const t of [plus(NOW, 1), plus(NOW, 1000)]) {
      setNow(t);
      expect((await all()).get(a.id)?.cancellable).toBe(false);
    }

    // cancellable === true ⇔ huỷ trả 200 ở cùng now
    setNow(NOW);
    for (const [id, item] of m) {
      const res = await cancelMine(ka.cookie, id);
      expect(res.status === 200, `đơn ${id}`).toBe(item.cancellable);
    }
  });

  it("TC-017: meta.serverTime; mọi response no-store (200, 400, 401, 403)", async () => {
    const ka = await createCustomer();
    const staff = await createCustomer({ role: Role.STAFF });
    const ok = await listMine(ka.cookie);
    expect(ok.body.meta.serverTime).toBe("2026-11-13T11:00:00.000Z");
    const responses = [
      ok,
      await listMine(ka.cookie, { tab: "abc" }),
      await listMine(undefined),
      await listMine(staff.cookie),
    ];
    expect(responses.map((r) => r.status)).toEqual([200, 400, 401, 403]);
    for (const r of responses) expect(r.get("Cache-Control")).toBe("no-store");
  });

  it("TC-018: đơn ở cụm / sân ngừng vẫn hiện và huỷ được (Q-QA-06); mỗi buổi định kỳ là một đơn", async () => {
    const ka = await createCustomer();
    const sport = await createSport();
    const venueX = await createVenue({ isActive: false });
    const x1 = await createCourt(venueX.id, sport.id, { name: "Sân X1", withPrices: false });
    const a3 = await createCourt(A.venue.id, A.pickleball.id, {
      name: "Sân A3",
      isActive: false,
      withPrices: false,
    });
    const onX = await mkRow({
      userId: ka.user.id,
      courtId: x1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    const onA3 = await mkRow({
      userId: ka.user.id,
      courtId: a3.id,
      startAt: vn("2026-11-15", "19:00"),
    });
    const recurring = await prisma.recurringBooking.create({
      data: {
        userId: ka.user.id,
        courtId: A.s2.id,
        dayOfWeek: 0,
        startTime: "18:00",
        endTime: "19:00",
        startDate: new Date("2026-11-15T00:00:00.000Z"),
        weeks: 3,
      },
    });
    const weekly = [];
    for (const date of ["2026-11-15", "2026-11-22", "2026-11-29"]) {
      weekly.push(
        await mkRow({
          userId: ka.user.id,
          courtId: A.s2.id,
          startAt: vn(date, "18:00"),
          recurringId: recurring.id,
        }),
      );
    }
    const res = await listMine(ka.cookie);
    expect(idsOf(res)).toEqual(
      expect.arrayContaining([onX.id, onA3.id, ...weekly.map((w) => w.id)]),
    );
    expect(res.body.meta.total).toBe(5);
    expect(itemOf(res, onX.id)?.venue.isActive).toBe(false);
    expect(itemOf(res, onA3.id)?.venue.isActive).toBe(true);

    for (const r of [onX, onA3]) {
      const c = await cancelMine(ka.cookie, r.id);
      expect(c.status).toBe(200);
      expect((await rowOf(r.id)).status).toBe(CANCELLED);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("POST /api/me/bookings/:id/cancel", () => {
  it("TC-020: huỷ thành công – 200, đúng khoá, DB ghi cancelled_at / cancelled_by, body bị bỏ qua", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer();
    const r1 = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    const r2 = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "20:00"),
      status: PENDING,
    });
    const res = await cancelMine(ka.cookie, r1.id, {
      status: "CONFIRMED",
      userId: kb.user.id,
      cancelledBy: "ADMIN",
      cancelledAt: "2020-01-01T00:00:00Z",
    });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    // ux-power 2.3: chỉ THÊM `undo` (tương thích ngược)
    expect(Object.keys(res.body.data).sort()).toEqual([...ITEM_KEYS, "undo"].sort());
    expect(res.body.data).toMatchObject({
      id: r1.id,
      status: "CANCELLED",
      cancellable: false,
      cancelDeadline: null,
      cancelledAt: "2026-11-13T11:00:00.000Z",
      totalPrice: "300000",
    });
    const db = await rowOf(r1.id);
    expect(db).toMatchObject({
      status: CANCELLED,
      cancelledAt: NOW,
      cancelledBy: CancelActor.CUSTOMER,
      userId: ka.user.id,
    });
    expect(db.totalPrice.toString()).toBe("300000");

    const pending = await cancelMine(ka.cookie, r2.id);
    expect(pending.status).toBe(200);
    expect((await rowOf(r2.id)).status).toBe(CANCELLED);
  });

  it("TC-021: 401 / 403 (vai trò trước validate); đơn không đổi", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    const before = await rowOf(row.id);
    const staff = await createCustomer({ role: Role.STAFF });
    const admin = await createCustomer({ role: Role.ADMIN });
    expect((await cancelMine(undefined, row.id)).status).toBe(401);
    expect((await cancelMine("access_token=hong", row.id)).status).toBe(401);
    expect((await cancelMine(staff.cookie, row.id)).body).toEqual(FORBIDDEN);
    expect((await cancelMine(admin.cookie, row.id)).status).toBe(403);
    expect((await cancelMine(staff.cookie, "abc")).status).toBe(403);
    expect(await rowOf(row.id)).toEqual(before);
  });

  it("TC-022: :id sai → 400 Mã không hợp lệ", async () => {
    const ka = await createCustomer();
    for (const id of ["abc", "0", "-1", "1.5", "1e1", "0x10", "2147483648", "%20"]) {
      const res = await cancelMine(ka.cookie, id);
      expect(res.status, id).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details[0]).toEqual({ field: "id", message: "Mã không hợp lệ" });
    }
  });

  it("TC-023: đơn của người khác (mọi trạng thái) và id không tồn tại → 404 giống hệt; đơn KB không đổi", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer();
    const theirs = [
      await mkRow({ userId: kb.user.id, courtId: A.s1.id, startAt: vn("2026-11-15", "18:00") }),
      await mkRow({
        userId: kb.user.id,
        courtId: A.s1.id,
        startAt: vn("2026-11-15", "19:00"),
        status: CANCELLED,
      }),
      await mkRow({
        userId: kb.user.id,
        courtId: A.s1.id,
        startAt: vn("2026-11-15", "20:00"),
        status: CHECKED_IN,
      }),
    ];
    const before = await Promise.all(theirs.map((r) => rowOf(r.id)));
    const bodies = [];
    for (const id of [...theirs.map((r) => r.id), 2147483647]) {
      const res = await cancelMine(ka.cookie, id);
      expect(res.status).toBe(404);
      bodies.push(res.body);
    }
    for (const b of bodies) expect(b).toEqual(NOT_FOUND);
    expect(await Promise.all(theirs.map((r) => rowOf(r.id)))).toEqual(before);

    const detail = await request(app)
      .get(`/api/me/bookings/${theirs[0]!.id}`)
      .set("Cookie", ka.cookie);
    expect(detail.status).toBe(404);
    expect(JSON.stringify(detail.body)).not.toContain("2026-11-15");
  });

  it("TC-024: đơn đã huỷ → 409, cancelled_at / cancelled_by giữ giá trị cũ", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
      status: CANCELLED,
      cancelledAt: new Date("2026-11-10T03:00:00Z"),
      cancelledBy: CancelActor.CUSTOMER,
    });
    const before = await rowOf(row.id);
    const res = await cancelMine(ka.cookie, row.id);
    expect(res.status).toBe(409);
    expect(res.body).toEqual(ALREADY);
    expect(await rowOf(row.id)).toEqual(before);
  });

  it("TC-025: CHECKED_IN, đang diễn ra, đã qua, PENDING đã qua, startAt = now → 422 BOOKING_NOT_CANCELLABLE", async () => {
    const ka = await createCustomer();
    const u = ka.user.id;
    const rows = [
      await mkRow({
        userId: u,
        courtId: A.s1.id,
        startAt: vn("2026-11-15", "18:00"),
        status: CHECKED_IN,
      }),
      await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-13", "17:30") }),
      await mkRow({ userId: u, courtId: A.s1.id, startAt: vn("2026-11-12", "18:00") }),
      await mkRow({
        userId: u,
        courtId: A.s1.id,
        startAt: vn("2026-11-12", "19:00"),
        status: PENDING,
      }),
      await mkRow({ userId: u, courtId: A.s1.id, startAt: NOW }),
    ];
    for (const r of rows) {
      const before = await rowOf(r.id);
      const res = await cancelMine(ka.cookie, r.id);
      expect(res.status).toBe(422);
      expect(res.body).toEqual(NOT_CANCELLABLE);
      expect(await rowOf(r.id)).toEqual(before);
    }
  });

  it("TC-026: còn 23 giờ 30 / 1 giờ / 1 phút → 422 CANCEL_DEADLINE_PASSED", async () => {
    const ka = await createCustomer();
    for (const startAt of [
      vn("2026-11-14", "17:30"),
      vn("2026-11-13", "19:00"),
      plus(NOW, MINUTE),
    ]) {
      const r = await mkRow({ userId: ka.user.id, courtId: A.s1.id, startAt });
      const before = await rowOf(r.id);
      const res = await cancelMine(ka.cookie, r.id);
      expect(res.status).toBe(422);
      expect(res.body).toEqual(DEADLINE);
      expect(await rowOf(r.id)).toEqual(before);
    }
  });

  it("TC-027: biên đúng 24 giờ tới mili giây (Q-QA-01)", async () => {
    const ka = await createCustomer();
    const cases: [string, number][] = [
      ["17:59:59.999", 200],
      ["18:00:00.000", 200],
      ["18:00:00.001", 422],
      ["18:00:01.000", 422],
    ];
    for (const [time, expected] of cases) {
      setNow(NOW);
      const r = await mkRow({
        userId: ka.user.id,
        courtId: A.s1.id,
        startAt: vn("2026-11-14", "18:00"),
      });
      setNow(vn("2026-11-13", time));
      const res = await cancelMine(ka.cookie, r.id);
      expect(res.status, time).toBe(expected);
      if (expected === 422) expect(res.body).toEqual(DEADLINE);
    }
  });

  it("TC-028: thứ tự kiểm tra khi nhiều điều kiện cùng đúng", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer();
    const staff = await createCustomer({ role: Role.STAFF });
    const u = ka.user.id;
    const cancelledPast = await mkRow({
      userId: u,
      courtId: A.s1.id,
      startAt: vn("2026-11-10", "18:00"),
      status: CANCELLED,
    });
    const cancelledSoon = await mkRow({
      userId: u,
      courtId: A.s1.id,
      startAt: vn("2026-11-13", "19:00"),
      status: CANCELLED,
    });
    const checkedSoon = await mkRow({
      userId: u,
      courtId: A.s1.id,
      startAt: vn("2026-11-13", "19:00"),
      status: CHECKED_IN,
    });
    const kbCancelled = await mkRow({
      userId: kb.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
      status: CANCELLED,
    });
    const kbChecked = await mkRow({
      userId: kb.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
      status: CHECKED_IN,
    });

    expect((await cancelMine(ka.cookie, cancelledPast.id)).body).toEqual(ALREADY);
    expect((await cancelMine(ka.cookie, cancelledSoon.id)).body).toEqual(ALREADY);
    expect((await cancelMine(ka.cookie, checkedSoon.id)).body).toEqual(NOT_CANCELLABLE);
    expect((await cancelMine(ka.cookie, kbCancelled.id)).body).toEqual(NOT_FOUND);
    expect((await cancelMine(ka.cookie, kbChecked.id)).body).toEqual(NOT_FOUND);
    expect((await cancelMine(undefined, "abc")).status).toBe(401);
    expect((await cancelMine(staff.cookie, "abc")).status).toBe(403);
    expect((await cancelMine(ka.cookie, "abc")).status).toBe(400);
  });

  it("TC-029: dùng giờ máy chủ lúc nhận request, không tin header Date / body", async () => {
    const ka = await createCustomer();
    const r = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-14", "18:00"),
    });
    setNow(vn("2026-11-13", "17:58"));
    expect(itemOf(await listMine(ka.cookie), r.id)?.cancellable).toBe(true);
    setNow(vn("2026-11-13", "18:01"));
    const before = await rowOf(r.id);
    const res = await request(app)
      .post(`/api/me/bookings/${r.id}/cancel`)
      .set("Cookie", ka.cookie)
      .set("Date", vn("2026-11-13", "17:58").toUTCString())
      .send({ now: "2026-11-13T10:58:00Z" });
    expect(res.status).toBe(422);
    expect(res.body).toEqual(DEADLINE);
    expect(await rowOf(r.id)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Sau khi huỷ (BR-08)", () => {
  type Cell = { start: string; status: string };
  const cellsOf = async (slug: string, courtId: number, date: string) => {
    const res = await request(app).get(`/api/venues/${slug}/availability`).query({ date });
    expect(res.status).toBe(200);
    const court = (res.body.data.courts as { id: number; cells: Cell[] }[]).find(
      (x) => x.id === courtId,
    );
    const status = (start: string) => court?.cells.find((c) => c.start === start)?.status;
    return [status("18:00"), status("18:30")];
  };

  it("TC-035: khung trống lại trên lưới; khách khác đặt được; chính khách đặt lại được", async () => {
    const a = await clusterA();
    const ka = await createCustomer();
    const kb = await createCustomer();
    const r = await mkRow({
      userId: ka.user.id,
      courtId: a.s1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    expect(await cellsOf(a.venue.slug, a.s1.id, "2026-11-15")).toEqual(["BOOKED", "BOOKED"]);
    expect((await cancelMine(ka.cookie, r.id)).status).toBe(200);
    expect(await cellsOf(a.venue.slug, a.s1.id, "2026-11-15")).toEqual(["AVAILABLE", "AVAILABLE"]);
    const byKb = await postBookingBody(kb.cookie, bookingBody(a.s1.id, "2026-11-15", "18:00"));
    expect(byKb.status).toBe(201);

    // Ca khác: chính khách đặt lại đúng khung vừa huỷ
    const r2 = await mkRow({
      userId: ka.user.id,
      courtId: a.s2.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    expect((await cancelMine(ka.cookie, r2.id)).status).toBe(200);
    const again = await postBookingBody(ka.cookie, bookingBody(a.s2.id, "2026-11-15", "18:00"));
    expect(again.status).toBe(201);
  });

  it("TC-036: huỷ trả lại hạn mức 10 đơn", async () => {
    const ka = await createCustomer();
    await seedUpcoming(ka.user.id, 10, "2026-11-16");
    const body = (start: string) => bookingBody(A.s1.id, "2026-11-17", start);
    const eleventh = await postBookingBody(ka.cookie, body("08:00"));
    expect(eleventh.status).toBe(422);
    expect(eleventh.body.error.code).toBe("BOOKING_LIMIT_REACHED");
    const one = await prisma.booking.findFirstOrThrow({
      where: { userId: ka.user.id, status: CONFIRMED },
    });
    expect((await cancelMine(ka.cookie, one.id)).status).toBe(200);
    expect((await postBookingBody(ka.cookie, body("08:00"))).status).toBe(201);
    expect((await postBookingBody(ka.cookie, body("10:00"))).status).toBe(422);
  });

  it("TC-037: đơn định kỳ – huỷ từng buổi, các buổi khác và dòng recurring không đổi", async () => {
    const ka = await createCustomer();
    const recurring = await prisma.recurringBooking.create({
      data: {
        userId: ka.user.id,
        courtId: A.s1.id,
        dayOfWeek: 0,
        startTime: "18:00",
        endTime: "19:00",
        startDate: new Date("2026-11-15T00:00:00.000Z"),
        weeks: 3,
      },
    });
    const rows = [];
    for (const date of ["2026-11-15", "2026-11-22", "2026-11-29"]) {
      rows.push(
        await mkRow({
          userId: ka.user.id,
          courtId: A.s1.id,
          startAt: vn(date, "18:00"),
          recurringId: recurring.id,
        }),
      );
    }
    const before = await prisma.recurringBooking.findUniqueOrThrow({ where: { id: recurring.id } });
    expect((await cancelMine(ka.cookie, rows[1]!.id)).status).toBe(200);
    expect((await rowOf(rows[0]!.id)).status).toBe(CONFIRMED);
    expect((await rowOf(rows[1]!.id)).status).toBe(CANCELLED);
    expect((await rowOf(rows[2]!.id)).status).toBe(CONFIRMED);
    expect(
      await prisma.recurringBooking.findUniqueOrThrow({ where: { id: recurring.id } }),
    ).toEqual(before);
    expect(idsOf(await listMine(ka.cookie, { tab: "cancelled" }))).toEqual([rows[1]!.id]);
    expect(idsOf(await listMine(ka.cookie, { tab: "upcoming" }))).toEqual([
      rows[0]!.id,
      rows[2]!.id,
    ]);
  });

  it("TC-038: đơn chuyển tab sau khi huỷ; huỷ lại → 409", async () => {
    const ka = await createCustomer();
    const rows = [];
    for (const date of ["2026-11-15", "2026-11-16", "2026-11-17"]) {
      rows.push(await mkRow({ userId: ka.user.id, courtId: A.s1.id, startAt: vn(date, "18:00") }));
    }
    expect((await listMine(ka.cookie)).body.meta.total).toBe(3);
    expect((await listMine(ka.cookie, { tab: "cancelled" })).body.meta.total).toBe(0);
    expect((await cancelMine(ka.cookie, rows[1]!.id)).status).toBe(200);
    expect((await listMine(ka.cookie)).body.meta.total).toBe(2);
    const can = await listMine(ka.cookie, { tab: "cancelled" });
    expect(idsOf(can)).toEqual([rows[1]!.id]);
    const again = await cancelMine(ka.cookie, rows[1]!.id);
    expect(again.status).toBe(409);
    expect(again.body).toEqual(ALREADY);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-100: migration my_account_cancel_and_token_version", () => {
  type Col = { name: string; type: string; nullable: string; def: string | null };
  const column = async (table: string, name: string): Promise<Col | undefined> => {
    const rows = await prisma.$queryRaw<Col[]>`
      SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable,
             COLUMN_DEFAULT AS def
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND COLUMN_NAME = ${name}`;
    return rows[0];
  };

  it("đúng kiểu cột; cancelled_by không có khoá ngoại", async () => {
    expect(await column("bookings", "cancelled_at")).toMatchObject({
      type: "datetime(3)",
      nullable: "YES",
    });
    expect(await column("bookings", "cancelled_by")).toMatchObject({
      type: "enum('CUSTOMER','ADMIN')",
      nullable: "YES",
    });
    const tv = await column("users", "token_version");
    expect(tv).toMatchObject({ type: "int", nullable: "NO" });
    expect(String(tv?.def)).toBe("0");

    const fks = await prisma.$queryRaw<{ n: bigint | number }[]>`
      SELECT COUNT(*) AS n FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        AND COLUMN_NAME IN ('cancelled_by', 'cancelled_at') AND REFERENCED_TABLE_NAME IS NOT NULL`;
    expect(Number(fks[0]?.n)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// admin-bookings TC-090, TC-091 (design 2.8, Q4, TL-8): khách thấy lý do huỷ hộ, không thấy người
// huỷ; khách tự huỷ không ghi lý do / người huỷ dù body gửi kèm.
describe("admin-bookings TC-090: đơn bị Quản lý huỷ hộ trong Đơn của tôi", () => {
  it("cancelledBy, cancelReason đúng từng loại; không lộ cancelledById, tên / email Quản lý", async () => {
    const ka = await createCustomer();
    const ql = await createCustomer({ role: Role.ADMIN, name: "Quản lý Bí Mật" });
    const qlEmail = (await prisma.user.findUniqueOrThrow({ where: { id: ql.user.id } })).email;
    const start = vn("2026-11-20", "18:00");
    const base = { userId: ka.user.id, courtId: A.s1.id };
    const byAdmin = await mkRow({ ...base, startAt: start, status: CANCELLED });
    await prisma.booking.update({
      where: { id: byAdmin.id },
      data: {
        cancelledAt: plus(NOW, -HOUR),
        cancelledBy: CancelActor.ADMIN,
        cancelReason: "Sân 1 hỏng lưới",
        cancelledById: ql.user.id,
      },
    });
    const self = await mkRow({
      ...base,
      startAt: plus(start, 2 * HOUR),
      status: CANCELLED,
      cancelledAt: plus(NOW, -HOUR),
      cancelledBy: CancelActor.CUSTOMER,
    });
    const oldAdmin = await mkRow({
      ...base,
      startAt: plus(start, 4 * HOUR),
      status: CANCELLED,
      cancelledAt: plus(NOW, -HOUR),
      cancelledBy: CancelActor.ADMIN,
    });
    // Dữ liệu hỏng giả định: khách tự huỷ mà có lý do → vẫn không trả (chỉ trả khi ADMIN)
    await prisma.booking.update({ where: { id: self.id }, data: { cancelReason: "rò rỉ" } });
    const live = await mkRow({ ...base, startAt: plus(start, 24 * HOUR) });

    const cancelled = await listMine(ka.cookie, { tab: "cancelled" });
    expect(cancelled.status).toBe(200);
    for (const item of cancelled.body.data as Item[]) {
      expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);
    }
    const pick = (id: number) =>
      (cancelled.body.data as Array<Item & { cancelledBy: unknown; cancelReason: unknown }>).find(
        (x) => x.id === id,
      );
    expect(pick(byAdmin.id)).toMatchObject({
      cancelledBy: "ADMIN",
      cancelReason: "Sân 1 hỏng lưới",
    });
    expect(pick(self.id)).toMatchObject({ cancelledBy: "CUSTOMER", cancelReason: null });
    expect(pick(oldAdmin.id)).toMatchObject({ cancelledBy: "ADMIN", cancelReason: null });
    const raw = JSON.stringify(cancelled.body);
    expect(raw).not.toContain("cancelledById");
    expect(raw).not.toContain("Quản lý Bí Mật");
    expect(raw).not.toContain(qlEmail);
    expect(raw).not.toContain("rò rỉ");

    const upcoming = await listMine(ka.cookie, { tab: "upcoming" });
    expect(itemOf(upcoming, live.id)).toMatchObject({ cancelledBy: null, cancelReason: null });
  });
});

describe("admin-bookings TC-091: khách tự huỷ không ghi lý do / người huỷ (TL-8)", () => {
  it("body kèm reason, cancelledById bị bỏ; DB cancel_reason, cancelled_by_id NULL; 23 giờ vẫn 422", async () => {
    const ka = await createCustomer();
    const ql = await createCustomer({ role: Role.ADMIN });
    const far = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: plus(NOW, 48 * HOUR),
    });
    const res = await cancelMine(ka.cookie, far.id, {
      reason: "abcdef",
      cancelledById: ql.user.id,
      cancelledBy: "ADMIN",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ cancelledBy: "CUSTOMER", cancelReason: null });
    expect(Object.keys(res.body.data).sort()).toEqual([...ITEM_KEYS, "undo"].sort());
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: far.id } });
    expect(row).toMatchObject({ cancelledBy: "CUSTOMER", cancelReason: null, cancelledById: null });

    const near = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: plus(NOW, 23 * HOUR),
    });
    const late = await cancelMine(ka.cookie, near.id, { reason: "abcdef" });
    expect(late.status).toBe(422);
    expect(late.body).toEqual(DEADLINE);
  });
});

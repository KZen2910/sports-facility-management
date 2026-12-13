import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  DETAIL_KEYS,
  HOUR,
  MINUTE,
  N0,
  REASON,
  adminWorld,
  getCalendar,
  getDetail,
  getList,
  mkB,
  mkD123,
  mkR12,
  plus,
  postCancel,
  postCancelSeries,
  rowOf,
  vn,
} from "../../../test/adminBookingFixtures";
import { bookingBody, createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-bookings POST /api/admin/bookings/:id/cancel (test-cases mục 3) TC-030..TC-039, và bảng
// quyền chung cho 5 route (mục 6) TC-060, TC-061, TC-063.

// TC-039 (Q18, TL-14 – thay một phần bởi TB-1): Quản lý trong DEMO_READONLY_EMAILS không huỷ hộ
// được đơn / chuỗi của khách thật (không phải tài khoản seed).
const { DEMO_EMAIL } = vi.hoisted(() => ({
  DEMO_EMAIL: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_EMAIL] } };
});

const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;
const SECRET = process.env["JWT_SECRET"] ?? "";
const NOT_FOUND = { error: { code: "NOT_FOUND", message: "Không tìm thấy đơn" } };
const ALREADY = {
  error: { code: "BOOKING_ALREADY_CANCELLED", message: "Đơn này đã được huỷ trước đó" },
};
const NOT_CANCELLABLE = {
  error: { code: "BOOKING_NOT_CANCELLABLE", message: "Đơn này không thể huỷ" },
};
const REASON_ERR = [{ field: "reason", message: "Lý do huỷ cần từ 5 đến 300 ký tự" }];

let w: AdminWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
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

const D123_START = new Date("2026-11-28T11:00:00.000Z");

describe("TC-030: thành công trong 24 giờ, trường lạ bị bỏ, người huỷ từ phiên", () => {
  it("200 chi tiết đã huỷ; DB cancelled_by ADMIN, cancelled_by_id = QL, user_id / total_price không đổi", async () => {
    const d = await mkD123(w);
    const other = await mkD123(w, { courtId: w.A2.id });
    const otherBefore = await rowOf(other.id);
    vi.setSystemTime(new Date("2026-11-28T02:00:00.000Z")); // 09:00 VN, còn 9 giờ
    const res = await postCancel(w.QL.cookie, d.id, {
      reason: "  Sân 1 hỏng lưới  ",
      status: "CONFIRMED",
      cancelledBy: "CUSTOMER",
      cancelledById: w.KA.user.id,
      userId: w.KB.user.id,
      totalPrice: "1",
    });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    // ux-power 2.3: chỉ THÊM `undo` (tương thích ngược)
    expect(Object.keys(res.body.data).sort()).toEqual([...DETAIL_KEYS, "undo"].sort());
    expect(res.body.data).toMatchObject({
      id: d.id,
      status: "CANCELLED",
      cancelledAt: "2026-11-28T02:00:00.000Z",
      cancelledBy: "ADMIN",
      cancelReason: REASON,
      cancelledByUser: { name: "Nguyễn Văn Quản" },
      cancellable: false,
      customer: { name: "Nguyễn Văn An", phone: "0901234567", email: w.KA.user.email },
    });
    expect(res.body.meta).toEqual({ serverTime: "2026-11-28T02:00:00.000Z" });
    const row = await rowOf(d.id);
    expect(row).toMatchObject({
      status: CANCELLED,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: w.QL.user.id,
      cancelReason: REASON,
      userId: w.KA.user.id,
    });
    expect(row.totalPrice.toString()).toBe("450000");
    expect(await rowOf(other.id)).toEqual(otherBefore);
  });
});

describe("TC-031: biên startAt tới mili giây", () => {
  it.each([
    ["startAt − 1 ms", -1, CONFIRMED, 200],
    ["= startAt", 0, CONFIRMED, 422],
    ["startAt + 1 ms", 1, CONFIRMED, 422],
    ["PENDING, startAt − 1 ms", -1, PENDING, 200],
  ])("%s → %d", async (_name, offset, status, code) => {
    const d = await mkD123(w, { status });
    const before = await rowOf(d.id);
    vi.setSystemTime(plus(D123_START, offset));
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    expect(res.status).toBe(code);
    if (code === 422) {
      expect(res.body).toEqual(NOT_CANCELLABLE);
      expect(await rowOf(d.id)).toEqual(before);
    }
  });
});

describe("TC-032: từng mã lỗi, đơn không đổi", () => {
  it.each([
    ["CHECKED_IN 28/11", { status: CHECKED_IN }, 422, NOT_CANCELLABLE],
    ["CONFIRMED đang diễn ra", { startAt: plus(N0, -30 * MINUTE) }, 422, NOT_CANCELLABLE],
    ["CONFIRMED đã qua 20/11", { startAt: vn("2026-11-20", "18:00") }, 422, NOT_CANCELLABLE],
    [
      "CANCELLED bởi khách",
      { status: CANCELLED, cancelledAt: new Date("2026-11-01T00:00:00Z") },
      409,
      ALREADY,
    ],
  ])("%s → %d", async (_name, over, code, body) => {
    const d = await mkD123(w, over);
    const before = await rowOf(d.id);
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    expect(res.status).toBe(code);
    expect(res.body).toEqual(body);
    expect(await rowOf(d.id)).toEqual(before);
  });

  it("CANCELLED bởi QL2 → 409, không ghi đè người huỷ / lý do", async () => {
    const d = await mkD123(w, {
      status: CANCELLED,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: w.QL2.user.id,
      cancelReason: "Lý do của QL2",
    });
    const before = await rowOf(d.id);
    const res = await postCancel(w.QL.cookie, d.id, { reason: REASON });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(ALREADY);
    expect(await rowOf(d.id)).toEqual(before);
  });

  it("không tồn tại → 404 'Không tìm thấy đơn'", async () => {
    const res = await postCancel(w.QL.cookie, 2147483647, { reason: REASON });
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
  });
});

describe("TC-033: thứ tự phân loại khi 2 điều kiện sai cùng lúc", () => {
  it("(a) id sai + reason rỗng → 400; (b) không tồn tại + reason 3 ký tự → 400", async () => {
    const a = await postCancel(w.QL.cookie, "abc", { reason: "" });
    expect(a.status).toBe(400);
    const b = await postCancel(w.QL.cookie, 2147483647, { reason: "abc" });
    expect(b.status).toBe(400);
    expect(b.body.error.details).toEqual(REASON_ERR);
  });
  it("(c) CANCELLED + đã qua, (d) CANCELLED có checked_in_at → 409; (e) CHECKED_IN + đã qua → 422", async () => {
    const c = await mkD123(w, { status: CANCELLED, startAt: vn("2026-11-20", "18:00") });
    const d = await mkD123(w, {
      status: CANCELLED,
      checkedInAt: new Date("2026-11-28T10:52:00.000Z"),
      checkedInById: w.NV.user.id,
    });
    const e = await mkD123(w, { status: CHECKED_IN, startAt: vn("2026-11-20", "18:00") });
    expect((await postCancel(w.QL.cookie, c.id, { reason: REASON })).body).toEqual(ALREADY);
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).body).toEqual(ALREADY);
    expect((await postCancel(w.QL.cookie, e.id, { reason: REASON })).body).toEqual(NOT_CANCELLABLE);
  });
  it("(f) khách + id sai + body rỗng → 403 (vai trò trước validate)", async () => {
    const res = await postCancel(w.KA.cookie, "abc");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});

describe("TC-034: lý do huỷ", () => {
  const nfd = (n: number) => "ệ".normalize("NFD").repeat(n);
  it.each([
    ["thiếu", {}],
    ["không có body", undefined],
    ["null", { reason: null }],
    ["số", { reason: 123 }],
    ["rỗng", { reason: "" }],
    ["khoảng trắng", { reason: "    " }],
    ["4 ký tự", { reason: "abcd" }],
    ["'  abcd  '", { reason: "  abcd  " }],
    ["301 ký tự", { reason: "x".repeat(301) }],
    ["151 emoji ngoài BMP", { reason: "🏸".repeat(151) }],
    ["301 chữ NFD", { reason: nfd(301) }],
    ["body là mảng rỗng (BUG-03)", []],
    ["abcd + 1 dấu kết hợp (T-3: chỉ hiện 4 chữ)", { reason: "abcd\u0301" }],
  ])("%s → 400 trường reason, đơn không đổi", async (_name, body) => {
    const d = await mkD123(w);
    const before = await rowOf(d.id);
    const res = await postCancel(w.QL.cookie, d.id, body);
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(REASON_ERR);
    expect(await rowOf(d.id)).toEqual(before);
  });

  it.each([
    ["NUL", "abc\u0000def"],
    ["ZWSP", "abc​def"],
    ["RLO", "abc‮def"],
  ])("%s → 400 trường reason", async (_name, reason) => {
    const d = await mkD123(w);
    const res = await postCancel(w.QL.cookie, d.id, { reason });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((x: { field: string }) => x.field)).toEqual(["reason"]);
  });

  // BUG-02: trước đây 200 (U+FFFF lưu nguyên, surrogate lẻ lưu thành U+FFFD, chữ "Zalgo")
  it.each([
    ["noncharacter U+FFFF", "Sân 1 \uffffhỏng"],
    ["surrogate lẻ", "abcde\ud800"],
    ["4 dấu kết hợp liên tiếp", "abcd\u0301\u0301\u0301\u0301"],
  ])("%s → 400 'Lý do huỷ chứa ký tự không hợp lệ', đơn không đổi", async (_name, reason) => {
    const d = await mkD123(w);
    const before = await rowOf(d.id);
    const res = await postCancel(w.QL.cookie, d.id, { reason });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: "reason", message: "Lý do huỷ chứa ký tự không hợp lệ" },
    ]);
    expect(await rowOf(d.id)).toEqual(before);
  });

  it.each([
    ["5 ký tự", "abcde", "abcde"],
    ["300 ký tự", "x".repeat(300), "x".repeat(300)],
    ["xuống dòng / tab", "Dòng 1\nDòng 2\r\n\tDòng 3", "Dòng 1 Dòng 2 Dòng 3"],
    ["NFD → NFC", "Lưới hỏng".normalize("NFD"), "Lưới hỏng".normalize("NFC")],
    ["HTML nguyên văn", "<script>alert(1)</script>", "<script>alert(1)</script>"],
    ["150 emoji ngoài BMP (300 UTF-16)", "🏸".repeat(150), "🏸".repeat(150)],
    ["abc🏸 (.length 5)", "abc🏸", "abc🏸"],
    ["300 chữ NFD → 300 NFC", nfd(300), "ệ".repeat(300)],
  ])("%s → 200, lưu đã chuẩn hoá, không cắt", async (_name, reason, saved) => {
    const d = await mkD123(w);
    const res = await postCancel(w.QL.cookie, d.id, { reason });
    expect(res.status).toBe(200);
    expect((await rowOf(d.id)).cancelReason).toBe(saved);
    expect(res.body.data.cancelReason).toBe(saved);
  });
});

describe("TC-035: :id sai dạng", () => {
  it.each(["abc", "0", "-1", "1.5", "1e3", "2147483648", "%201"])(":id = %s → 400", async (id) => {
    const res = await postCancel(w.QL.cookie, id, { reason: REASON });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });
});

describe("TC-036: sân / cụm ngừng vẫn huỷ được", () => {
  it("A3 (sân ngừng), X1 (cụm ngừng) → 200", async () => {
    for (const courtId of [w.A3.id, w.X1.id]) {
      const d = await mkD123(w, { courtId });
      expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
    }
  });
});

describe("TC-037: khung giờ trống lại sau khi huỷ hộ", () => {
  it("ô 18:00, 18:30 A1 hết BOOKED; KA đặt được (201)", async () => {
    const d = await mkB({
      userId: w.KB.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-25", "18:00"),
      minutes: 60,
    });
    const cellsOf = async () => {
      const res = await request(app).get(`/api/venues/${w.A.slug}/availability`).query({
        date: "2026-11-25",
      });
      expect(res.status).toBe(200);
      const court = (
        res.body.data.courts as Array<{
          id: number;
          cells: Array<{ start: string; status: string }>;
        }>
      ).find((c) => c.id === w.A1.id);
      return Object.fromEntries((court?.cells ?? []).map((c) => [c.start, c.status]));
    };
    const before = await cellsOf();
    expect(before["18:00"]).toBe("BOOKED");
    expect(before["18:30"]).toBe("BOOKED");
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
    const after = await cellsOf();
    expect(after["18:00"]).not.toBe("BOOKED");
    expect(after["18:30"]).not.toBe("BOOKED");
    const ka = await createCustomer();
    const res = await postBookingBody(ka.cookie, bookingBody(w.A1.id, "2026-11-25", "18:00", 60));
    expect(res.status).toBe(201);
  });
});

describe("TC-038: hạn mức 10 đơn trả lại ngay", () => {
  it("10 đơn → đơn 11 bị 422; huỷ hộ 1 đơn → đặt được 201", async () => {
    const k = await createCustomer();
    const ids: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = vn("2026-11-26", `${String(6 + i).padStart(2, "0")}:00`);
      ids.push(
        (await mkB({ userId: k.user.id, courtId: w.B1.id, startAt: start, minutes: 60 })).id,
      );
    }
    const body = bookingBody(w.A1.id, "2026-11-27", "07:00", 60);
    const first = await postBookingBody(k.cookie, body);
    expect(first.status).toBe(422);
    expect(first.body.error.code).toBe("BOOKING_LIMIT_REACHED");
    expect((await postCancel(w.QL.cookie, ids[0]!, { reason: REASON })).status).toBe(200);
    expect((await postBookingBody(k.cookie, body)).status).toBe(201);
  });
});

describe("TC-039 (sửa theo TB-1): Quản lý demo (DEMO_READONLY_EMAILS) không huỷ hộ được đơn khách thật", () => {
  it("guard demo đang bật (PATCH /api/me → 403); AC, AR đơn / chuỗi khách thật → 403, không đổi", async () => {
    const c = await createCustomer({ role: Role.ADMIN, name: "Quản lý Demo" });
    const demo = await prisma.user.update({
      where: { id: c.user.id },
      data: { email: DEMO_EMAIL },
    });
    const cookie = await cookieFor(demo);
    const patch = await request(app)
      .patch("/api/me")
      .set("Cookie", cookie)
      .send({ name: "Đổi tên", phone: null });
    expect(patch.status).toBe(403);
    expect(patch.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    const DEMO_403 = {
      error: { code: "DEMO_ACCOUNT_READONLY", message: "Tài khoản demo không được huỷ đơn này" },
    };
    const d = await mkD123(w);
    const before = await rowOf(d.id);
    const ac = await postCancel(cookie, d.id, { reason: REASON });
    expect(ac.status).toBe(403);
    expect(ac.body).toEqual(DEMO_403);
    expect(await rowOf(d.id)).toEqual(before);
    const r12 = await mkR12(w);
    const ar = await postCancelSeries(cookie, r12.series.id, { reason: REASON });
    expect(ar.status).toBe(403);
    expect(ar.body).toEqual(DEMO_403);
    // Huỷ đơn / chuỗi của tài khoản seed → 200: adminBookings.demo.int.test.ts (TC-153)
  });
});

// ---------------------------------------------------------------------------------------------
// Bảng quyền chung 5 route (TC-060, TC-061)
type Route = { name: string; call: (cookie: string | undefined, bad?: boolean) => request.Test };
const routes = (ids: () => { d: number; r: number }): Route[] => [
  { name: "AL", call: (c, bad) => getList(c, bad ? { status: "abc" } : {}) },
  { name: "AD", call: (c, bad) => getDetail(c, bad ? "abc" : ids().d) },
  {
    name: "AC",
    call: (c, bad) => (bad ? postCancel(c, "abc") : postCancel(c, ids().d, { reason: REASON })),
  },
  {
    name: "AR",
    call: (c, bad) =>
      bad ? postCancelSeries(c, "abc") : postCancelSeries(c, ids().r, { reason: REASON }),
  },
  { name: "CAL", call: (c, bad) => getCalendar(c, bad ? { venueId: "abc" } : { venueId: w.A.id }) },
];

describe("TC-060, TC-061: 401 / 403 cả 5 route, đơn / chuỗi không đổi, no-store", () => {
  let d123: { id: number };
  let r12: { series: { id: number }; ids: number[] };
  const ids = () => ({ d: d123.id, r: r12.series.id });
  const snapshot = async () => ({
    d: await rowOf(d123.id),
    r: await Promise.all(r12.ids.map((id) => rowOf(id))),
  });

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(N0);
    d123 = await mkD123(w);
    r12 = await mkR12(w);
    vi.useRealTimers();
  });

  it("TC-060: không cookie / ký sai / hết hạn / user đã xoá / token_version tăng → 401", async () => {
    const before = await snapshot();
    const t = Math.floor(N0.getTime() / 1000);
    const expired = jwt.sign(
      { sub: String(w.QL.user.id), role: "ADMIN", tv: 0, iat: t - 100, exp: t - 1 },
      SECRET,
      { algorithm: "HS256" },
    );
    const forged = jwt.sign(
      { sub: String(w.QL.user.id), role: "ADMIN", tv: 0 },
      "khoa-sai-0123456789",
      {
        algorithm: "HS256",
      },
    );
    const gone = await createCustomer({ role: Role.ADMIN });
    const goneCookie = gone.cookie;
    await prisma.user.delete({ where: { id: gone.user.id } });
    const bumped = await createCustomer({ role: Role.ADMIN });
    const bumpedCookie = bumped.cookie;
    await prisma.user.update({ where: { id: bumped.user.id }, data: { tokenVersion: 1 } });

    for (const r of routes(ids)) {
      for (const cookie of [
        undefined,
        `access_token=${forged}`,
        `access_token=${expired}`,
        goneCookie,
        bumpedCookie,
      ]) {
        const res = await r.call(cookie);
        expect(res.status, `${r.name} ${cookie?.slice(0, 20)}`).toBe(401);
        expect(["UNAUTHORIZED", "SESSION_EXPIRED"]).toContain(res.body.error.code);
        expect(res.get("Cache-Control")).toBe("no-store");
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it("TC-061: NV, KA (chủ D123), KB (chủ R12) → 403 kể cả tham số sai; không dữ liệu đơn", async () => {
    const before = await snapshot();
    for (const r of routes(ids)) {
      for (const who of [w.NV, w.KA, w.KB]) {
        for (const bad of [false, true]) {
          const res = await r.call(who.cookie, bad);
          expect(res.status, `${r.name} ${who.user.role} bad=${bad}`).toBe(403);
          expect(res.body).toEqual({
            error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
          });
          expect(res.get("Cache-Control")).toBe("no-store");
        }
      }
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("TC-063: không nhận người huỷ từ request", () => {
  it("query adminId, header X-User-Id, body cancelledById → DB cancelled_by_id = QL (phiên)", async () => {
    const d = await mkD123(w);
    const res = await request(app)
      .post(`/api/admin/bookings/${d.id}/cancel`)
      .query({ adminId: w.QL2.user.id })
      .set("Cookie", w.QL.cookie)
      .set("X-User-Id", String(w.QL2.user.id))
      .send({ reason: REASON });
    expect(res.status).toBe(200);
    expect((await rowOf(d.id)).cancelledById).toBe(w.QL.user.id);

    vi.setSystemTime(plus(N0, HOUR));
    const r12 = await mkR12(w);
    const rs = await postCancelSeries(w.QL.cookie, r12.series.id, {
      reason: REASON,
      cancelledById: w.QL2.user.id,
    });
    expect(rs.status).toBe(200);
    const rows = await prisma.booking.findMany({
      where: { recurringId: r12.series.id, cancelledBy: CancelActor.ADMIN },
      select: { cancelledById: true },
    });
    expect(rows.length).toBe(rs.body.data.cancelledCount);
    for (const r of rows) expect(r.cancelledById).toBe(w.QL.user.id);
  });
});

// Danh sách cũng không lộ lý do (TL-13) – kiểm nhanh sau các ca huỷ ở trên
describe("TC-002 (bổ sung): danh sách sau khi huỷ hộ không có cancelReason", () => {
  it("chuỗi JSON không chứa cancelReason / lý do", async () => {
    const res = await getList(w.QL.cookie, { venueId: w.A.id, status: "CANCELLED" });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("cancelReason");
    expect(JSON.stringify(res.body)).not.toContain(REASON);
  });
});

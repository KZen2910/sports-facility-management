import type request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  HOUR,
  ITEM_KEYS,
  N0,
  adminWorld,
  getList,
  mkB,
  mkD123,
  mkR12,
  vn,
  wipeQaBookings,
} from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor, createCourt, createVenue } from "../../../test/venueFixtures";

// admin-bookings GET /api/admin/bookings (test-cases mục 1): TC-001..TC-015, TC-055 (phần danh
// sách), TC-062. Mỗi nhóm dùng dữ liệu riêng (tuần riêng hoặc cụm riêng) để đếm chính xác.

const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;
type Item = { id: number; startAt: string; status: string; [k: string]: unknown };
const idsOf = (res: request.Response): number[] => (res.body.data as Item[]).map((x) => x.id);
const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as Array<{ field: string; message: string }>;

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

// ---------------------------------------------------------------------------------------------
describe("TC-001, TC-002: mặc định hôm nay → +6, hình dạng item", () => {
  let d123: { id: number };
  let r12: { series: { id: number }; ids: number[] };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(N0);
    await wipeQaBookings();
    d123 = await mkD123(w);
    r12 = await mkR12(w); // buổi 24/11 nằm trong tuần
    const statuses = [PENDING, CONFIRMED, CHECKED_IN, CANCELLED];
    // 23 đơn khác trong 23/11–29/11 (đủ trạng thái), giờ khác nhau
    for (let i = 0; i < 23; i++) {
      const day = `2026-11-${String(23 + (i % 7)).padStart(2, "0")}`;
      await mkB({
        userId: i % 2 === 0 ? w.KA.user.id : w.KB.user.id,
        courtId: i % 3 === 0 ? w.B1.id : w.A1.id,
        startAt: vn(day, `${String(6 + Math.floor(i / 7) * 3).padStart(2, "0")}:00`),
        status: statuses[i % 4],
      });
    }
    // Ngoài khoảng: 22/11 23:00 VN và 30/11 00:00 VN
    await mkB({
      userId: w.KA.user.id,
      courtId: w.N1.id,
      startAt: vn("2026-11-22", "23:00"),
      minutes: 60,
    });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.N1.id,
      startAt: vn("2026-11-30", "00:00"),
      minutes: 60,
    });
    vi.useRealTimers();
  });

  it("TC-001: 200, meta đúng, 20 phần tử sắp startAt tăng, mọi trạng thái, no-store", async () => {
    const res = await getList(w.QL.cookie);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 25,
      totalPages: 2,
      from: "2026-11-23",
      to: "2026-11-29",
      sort: "start_asc",
      serverTime: "2026-11-23T02:00:00.000Z",
      customer: null, // people Q8: chỉ có giá trị khi lọc customerId
    });
    const data = res.body.data as Item[];
    expect(data).toHaveLength(20);
    const starts = data.map((x) => x.startAt);
    expect([...starts].sort()).toEqual(starts);
    const page2 = await getList(w.QL.cookie, { page: 2 });
    const all = [...data, ...(page2.body.data as Item[])];
    expect(all).toHaveLength(25);
    expect(new Set(all.map((x) => x.status))).toEqual(
      new Set(["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"]),
    );
    for (const x of all) {
      expect(
        x.startAt >= "2026-11-22T17:00:00.000Z" && x.startAt < "2026-11-29T17:00:00.000Z",
      ).toBe(true);
    }
  });

  it("TC-002: item D123 đúng bằng design 2.3; buổi R12 index 3/8; không lộ dữ liệu", async () => {
    const all: Item[] = [];
    for (const page of [1, 2]) {
      const res = await getList(w.QL.cookie, { page });
      all.push(...(res.body.data as Item[]));
    }
    const item = all.find((x) => x.id === d123.id);
    expect(item).toEqual({
      id: d123.id,
      date: "2026-11-28",
      startAt: "2026-11-28T11:00:00.000Z",
      endAt: "2026-11-28T12:30:00.000Z",
      startTime: "18:00",
      endTime: "19:30",
      status: "CONFIRMED",
      totalPrice: "450000",
      createdAt: "2026-11-20T03:15:00.000Z",
      venue: { id: w.A.id, slug: w.A.slug, name: w.A.name, isActive: true },
      court: { id: w.A1.id, name: "Sân 1", isActive: true },
      sport: { id: w.pickleball.id, name: w.pickleball.name },
      customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
      recurring: null,
    });
    for (const x of all) expect(Object.keys(x).sort()).toEqual(ITEM_KEYS);
    const session = all.find((x) => x.id === r12.ids[2]);
    expect(session?.recurring).toEqual({ id: r12.series.id, index: 3, weeks: 8 });
    const text = JSON.stringify(all);
    for (const word of [
      w.KA.user.email,
      w.KB.user.email,
      "userId",
      "passwordHash",
      "tokenVersion",
      "cancelReason",
      "cancelledById",
      "checkedInById",
      '.00"',
    ]) {
      expect(text).not.toContain(word);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-003: kết hợp mọi bộ lọc (tuần 04/01/2027)", () => {
  it("chỉ còn đơn khớp tất cả; bỏ từng điều kiện → mở rộng đúng", async () => {
    const day = "2027-01-06";
    const mk = (userId: number, courtId: number, status: BookingStatus, h: string) =>
      mkB({ userId, courtId, status, startAt: vn(day, h) });
    const target = await mk(w.KB.user.id, w.A1.id, CONFIRMED, "08:00");
    const pending = await mk(w.KB.user.id, w.A1.id, PENDING, "10:00");
    const otherCourt = await mk(w.KB.user.id, w.A2.id, CONFIRMED, "08:00");
    const otherVenue = await mk(w.KB.user.id, w.B1.id, CONFIRMED, "08:00");
    const otherCustomer = await mk(w.KA.user.id, w.A1.id, CONFIRMED, "12:00");
    const base = { from: "2027-01-04", to: "2027-01-10" };
    const full = { ...base, venueId: w.A.id, courtId: w.A1.id, status: "CONFIRMED", q: "0912" };
    const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b);
    const run = async (q: Record<string, unknown>) => sorted(idsOf(await getList(w.QL.cookie, q)));

    const res = await getList(w.QL.cookie, full);
    expect(res.status).toBe(200);
    expect(idsOf(res)).toEqual([target.id]);
    expect(res.body.meta.total).toBe(1);

    const { courtId: _c, ...noCourt } = full;
    const { status: _s, ...noStatus } = full;
    const { q: _q, ...noQ } = full;
    const { venueId: _v, courtId: _c2, ...noVenue } = full;
    expect(await run(noCourt)).toEqual(sorted([target.id, otherCourt.id]));
    expect(await run(noStatus)).toEqual(sorted([target.id, pending.id]));
    expect(await run(noQ)).toEqual(sorted([target.id, otherCustomer.id]));
    expect(await run(noVenue)).toEqual(sorted([target.id, otherCourt.id, otherVenue.id]));
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-004, TC-005: tìm khách (họ tên, email, SĐT, ký tự đặc biệt) – tuần 11/01/2027", () => {
  const range = { from: "2027-01-11", to: "2027-01-17" };
  let ka: number;
  let kb: number;
  let kc: number;
  let kd: number;
  let kdUser: { id: number };

  beforeAll(async () => {
    const day = "2027-01-12";
    const KD = await createCustomer({ name: "Khách Đê", phone: "0984912345" });
    kdUser = KD.user;
    ka = (await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn(day, "08:00") })).id;
    kb = (await mkB({ userId: w.KB.user.id, courtId: w.A1.id, startAt: vn(day, "10:00") })).id;
    kc = (await mkB({ userId: w.KC.user.id, courtId: w.A1.id, startAt: vn(day, "12:00") })).id;
    kd = (await mkB({ userId: KD.user.id, courtId: w.A1.id, startAt: vn(day, "14:00") })).id;
  });

  const find = async (q: string) => {
    const res = await getList(w.QL.cookie, { ...range, q });
    expect(res.status).toBe(200);
    return idsOf(res);
  };

  it.each([
    ["Nguyễn Văn", "ka"],
    ["nguyen van an", "ka"],
    ["NGUYỄN", "ka"],
    ["0901 234", "ka"],
    ["0901-234", "ka"],
    ["+84901234", "ka"],
    ["+84 90 123", "ka"],
    ["84901234567", "ka"],
    ["84912", "kd"],
    ["+84912", "kb"],
    ["đức", "kb"],
  ])("q = %j khớp %s", async (q, who) => {
    const want = { ka, kb, kc, kd }[who as "ka" | "kb" | "kc" | "kd"];
    const ids = await find(q);
    expect(ids).toContain(want);
    if (q === "84912") expect(ids).not.toContain(kb);
    if (q === "+84912") expect(ids).not.toContain(kd);
  });

  it("một phần email khớp; TL-6: 'duc' KHÔNG khớp 'Đức' (utf8mb4_unicode_ci coi đ là chữ riêng)", async () => {
    const email = (await prisma.user.findUniqueOrThrow({ where: { id: kdUser.id } })).email;
    expect(await find(email.slice(5, 20))).toEqual([kd]);
    // Hành vi quan sát thật trên MySQL 8.4: "d" không khớp "đ"
    expect(await find("duc")).not.toContain(kb);
  });

  it("TC-005: '50%_off' chỉ KC; %%, __, \\ không khớp ai; chuỗi SQL không lỗi", async () => {
    expect(await find("50%_off")).toEqual([kc]);
    expect(await find("%%")).toEqual([]);
    expect(await find("__")).toEqual([]);
    expect(await find("\\\\")).toEqual([]);
    expect(await find("' OR 1=1 --")).toEqual([]);
    expect(await find("<script>")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-006, TC-007: id bỏ mọi lọc khác; recurringId bỏ khoảng ngày", () => {
  it("TC-006: id + bộ lọc khác → đúng D123; id không tồn tại → rỗng; bookingId bị bỏ; tham số sai → 400", async () => {
    const d = await mkD123(w);
    const res = await getList(w.QL.cookie, {
      id: d.id,
      from: "2026-12-01",
      to: "2026-12-07",
      venueId: w.B.id,
      status: "CANCELLED",
      q: "zz",
    });
    expect(res.status).toBe(200);
    expect(idsOf(res)).toEqual([d.id]);
    expect(res.body.meta).toMatchObject({ total: 1, from: null, to: null });

    const none = await getList(w.QL.cookie, { id: 2147483647 });
    expect(none.status).toBe(200);
    expect(none.body.data).toEqual([]);
    expect(none.body.meta.total).toBe(0);

    const lax = await getList(w.QL.cookie, { bookingId: d.id });
    expect(lax.status).toBe(200);
    expect(lax.body.meta).toMatchObject({ from: "2026-11-23", to: "2026-11-29" });

    const bad1 = await getList(w.QL.cookie, { id: d.id, from: "abc" });
    expect(bad1.status).toBe(400);
    expect(detailsOf(bad1)).toEqual([{ field: "from", message: "Ngày không hợp lệ" }]);
    const bad2 = await getList(w.QL.cookie, { id: d.id, from: "2026-11-29", to: "2026-11-23" });
    expect(bad2.status).toBe(400);
    expect(detailsOf(bad2)).toEqual([
      { field: "to", message: "Ngày kết thúc phải từ ngày bắt đầu trở đi" },
    ]);
    const r12 = await mkR12(w);
    const bad3 = await getList(w.QL.cookie, { recurringId: r12.series.id, status: "abc" });
    expect(bad3.status).toBe(400);
    expect(detailsOf(bad3)).toEqual([{ field: "status", message: "Trạng thái không hợp lệ" }]);
  });

  it("TC-007: recurringId → 8 buổi mọi ngày / trạng thái; lọc status; id ưu tiên; chuỗi không có → rỗng", async () => {
    const r12 = await mkR12(w);
    const d = await mkD123(w);
    const all = await getList(w.QL.cookie, { recurringId: r12.series.id });
    expect(all.status).toBe(200);
    expect(idsOf(all)).toEqual(r12.ids);
    expect(all.body.meta).toMatchObject({ total: 8, from: null, to: null });
    const confirmed = await getList(w.QL.cookie, {
      recurringId: r12.series.id,
      status: "CONFIRMED",
    });
    expect(idsOf(confirmed)).toEqual(r12.ids.slice(1));
    const ranged = await getList(w.QL.cookie, {
      recurringId: r12.series.id,
      from: "2026-12-01",
      to: "2026-12-02",
    });
    expect(idsOf(ranged)).toEqual(r12.ids);
    const byId = await getList(w.QL.cookie, { recurringId: r12.series.id, id: d.id });
    expect(idsOf(byId)).toEqual([d.id]);
    const none = await getList(w.QL.cookie, { recurringId: 2147483647 });
    expect(none.body.data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-008: ngày lịch VN, biên nửa đêm, mọi TZ (lọc thêm venueId = N để cô lập)", () => {
  it.each(["UTC", "America/New_York"])("TZ=%s", async (tz) => {
    const before = process.env["TZ"];
    process.env["TZ"] = tz;
    try {
      const venue = await createVenue({ openTime: "00:00", closeTime: "24:00" });
      const court = await createCourt(venue.id, w.badminton.id, { name: "Sân 1" });
      const a = await mkB({
        userId: w.KA.user.id,
        courtId: court.id,
        startAt: vn("2026-11-23", "00:00"),
        minutes: 60,
      });
      const b = await mkB({
        userId: w.KA.user.id,
        courtId: court.id,
        startAt: new Date("2026-11-22T16:59:59.999Z"),
        minutes: 60,
      });
      const c = await mkB({
        userId: w.KA.user.id,
        courtId: court.id,
        startAt: vn("2026-11-23", "23:00"),
        minutes: 60,
      });
      const d = await mkB({
        userId: w.KA.user.id,
        courtId: court.id,
        startAt: vn("2026-11-24", "00:00"),
        minutes: 60,
      });
      const res = await getList(w.QL.cookie, {
        from: "2026-11-23",
        to: "2026-11-23",
        venueId: venue.id,
      });
      expect(res.status).toBe(200);
      expect(idsOf(res)).toEqual([a.id, c.id]);
      expect(idsOf(res)).not.toContain(b.id);
      expect(idsOf(res)).not.toContain(d.id);
      const last = (res.body.data as Item[])[1];
      expect(last).toMatchObject({ date: "2026-11-23", startTime: "23:00", endTime: "24:00" });
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-009, TC-055: biên 92 ngày, mặc định from / to, năm biên", () => {
  it("92 → 200; 93 → 400; thiếu to / from; cùng ngày", async () => {
    const ok = await getList(w.QL.cookie, { from: "2026-11-23", to: "2027-02-22" });
    expect(ok.status).toBe(200);
    const bad = await getList(w.QL.cookie, { from: "2026-11-23", to: "2027-02-23" });
    expect(bad.status).toBe(400);
    expect(detailsOf(bad)).toEqual([{ field: "to", message: "Chỉ xem tối đa 92 ngày một lần" }]);

    const noTo = await getList(w.QL.cookie, { from: "2026-12-01" });
    expect(noTo.body.meta).toMatchObject({ from: "2026-12-01", to: "2026-12-07" });
    const noFrom = await getList(w.QL.cookie, { to: "2026-12-07" });
    expect(noFrom.body.meta).toMatchObject({ from: "2026-12-01", to: "2026-12-07" });

    const past = await mkB({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-12", "08:00"),
    });
    const pastRes = await getList(w.QL.cookie, { to: "2026-11-16", venueId: w.B.id });
    expect(pastRes.status).toBe(200);
    expect(pastRes.body.meta).toMatchObject({ from: "2026-11-10", to: "2026-11-16" });
    expect(idsOf(pastRes)).toContain(past.id);

    const far = await getList(w.QL.cookie, { to: "2027-06-30" });
    expect(far.status).toBe(200);
    expect(far.body.meta).toMatchObject({ from: "2027-06-24", to: "2027-06-30" });
    const same = await getList(w.QL.cookie, { from: "2026-11-23", to: "2026-11-23" });
    expect(same.status).toBe(200);
  });

  it.each(["0001-01-01", "1970-01-01", "1999-12-31", "2100-01-01", "9999-12-31"])(
    "TC-055: from / to = %s → 400 'Ngày không hợp lệ'",
    async (date) => {
      const a = await getList(w.QL.cookie, { from: date, to: "2026-11-29" });
      expect(a.status).toBe(400);
      expect(detailsOf(a)).toContainEqual({ field: "from", message: "Ngày không hợp lệ" });
      const b = await getList(w.QL.cookie, { from: "2026-11-23", to: date });
      expect(b.status).toBe(400);
      expect(detailsOf(b)).toContainEqual({ field: "to", message: "Ngày không hợp lệ" });
    },
  );

  it("TC-055, Q-QA-09: ngày tự tính được vượt khoảng 2000..2099", async () => {
    const a = await getList(w.QL.cookie, { from: "2099-12-31" });
    expect(a.status).toBe(200);
    expect(a.body.meta.to).toBe("2100-01-06");
    const b = await getList(w.QL.cookie, { to: "2000-01-01" });
    expect(b.status).toBe(200);
    expect(b.body.meta.from).toBe("1999-12-26");
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-010, TC-011: dữ liệu sai → 400 đúng trường, không 500", () => {
  it.each([
    [{ from: "2026-11-29", to: "2026-11-23" }, "to", "Ngày kết thúc phải từ ngày bắt đầu trở đi"],
    [{ q: "a" }, "q", "Nhập ít nhất 2 ký tự"],
    [{ q: "x".repeat(101) }, "q", "Tối đa 100 ký tự"],
    [{ q: "  " }, "q", "Nhập ít nhất 2 ký tự"],
    [{ q: "\t\n " }, "q", "Nhập ít nhất 2 ký tự"],
    [{ q: " a " }, "q", "Nhập ít nhất 2 ký tự"],
    [{ courtId: "5" }, "courtId", "Chọn cụm sân trước khi chọn sân"],
    [{ from: "2026-13-01" }, "from", "Ngày không hợp lệ"],
    [{ from: "2026-02-30" }, "from", "Ngày không hợp lệ"],
    [{ from: "23/11/2026" }, "from", "Ngày không hợp lệ"],
    [{ from: "" }, "from", "Ngày không hợp lệ"],
    [{ from: ["2026-11-23", "2026-11-24"] }, "from", "Ngày không hợp lệ"],
    [{ status: "abc" }, "status", "Trạng thái không hợp lệ"],
    [{ status: "confirmed" }, "status", "Trạng thái không hợp lệ"],
    [{ status: "" }, "status", "Trạng thái không hợp lệ"],
    [{ page: "0" }, "page", "Trang không hợp lệ"],
    [{ page: "-1" }, "page", "Trang không hợp lệ"],
    [{ page: "1.5" }, "page", "Trang không hợp lệ"],
    [{ page: "abc" }, "page", "Trang không hợp lệ"],
    [{ page: "1001" }, "page", "Trang không hợp lệ"],
    [{ page: " 1" }, "page", "Trang không hợp lệ"],
    [{ sort: "created_desc" }, "sort", "Sắp xếp không hợp lệ"],
    [{ sort: "abc" }, "sort", "Sắp xếp không hợp lệ"],
    [{ venueId: "0" }, "venueId", "Mã không hợp lệ"],
    [{ venueId: "abc" }, "venueId", "Mã không hợp lệ"],
    [{ venueId: "2147483648" }, "venueId", "Mã không hợp lệ"],
    [{ id: "1.5" }, "id", "Mã không hợp lệ"],
    [{ recurringId: "-1" }, "recurringId", "Mã không hợp lệ"],
    [{ id: "5", page: "0" }, "page", "Trang không hợp lệ"],
  ])("%j → 400 %s", async (query, field, message) => {
    const res = await getList(w.QL.cookie, query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(detailsOf(res)).toEqual([{ field, message }]);
    expect(res.get("Cache-Control")).toBe("no-store");
  });

  it("đối chứng: '  An  ' = 'An'; 'Nguyễn   Văn' khớp KA; 100 ký tự có khoảng trắng hai đầu → 200; page=1000 → 200", async () => {
    const day = "2027-01-20";
    const mine = await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn(day, "08:00") });
    const range = { from: "2027-01-18", to: "2027-01-24" };
    const a = await getList(w.QL.cookie, { ...range, q: "  An  " });
    const b = await getList(w.QL.cookie, { ...range, q: "An" });
    expect(a.status).toBe(200);
    expect(idsOf(a)).toEqual(idsOf(b));
    expect(idsOf(await getList(w.QL.cookie, { ...range, q: "Nguyễn   Văn" }))).toContain(mine.id);
    const long = await getList(w.QL.cookie, { ...range, q: `  ${"x".repeat(100)}  ` });
    expect(long.status).toBe(200);
    const p = await getList(w.QL.cookie, { page: "1000" });
    expect(p.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-012, TC-013: phân trang không kẹp, sắp xếp ổn định", () => {
  it("TC-012: 45 đơn → 20/20/5; trang 4 và 1000 rỗng, total đúng, page không kẹp", async () => {
    const venue = await createVenue({ openTime: "00:00", closeTime: "24:00" });
    const court = await createCourt(venue.id, w.badminton.id, { name: "Sân P" });
    const made: number[] = [];
    for (let i = 0; i < 45; i++) {
      const start = new Date(vn("2026-11-23", "00:00").getTime() + i * 3 * HOUR);
      made.push(
        (await mkB({ userId: w.KA.user.id, courtId: court.id, startAt: start, minutes: 60 })).id,
      );
    }
    const seen: number[] = [];
    for (const [page, len] of [
      [1, 20],
      [2, 20],
      [3, 5],
    ] as const) {
      const res = await getList(w.QL.cookie, { venueId: venue.id, page });
      expect(res.body.data).toHaveLength(len);
      seen.push(...idsOf(res));
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([...made].sort((a, b) => a - b));
    for (const page of [4, 1000]) {
      const res = await getList(w.QL.cookie, { venueId: venue.id, page });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toMatchObject({ page, total: 45, totalPages: 3 });
    }
  });

  it("TC-013: cùng giờ theo id (asc tăng, desc giảm); nhóm cùng giờ cắt giữa trang không lặp / mất", async () => {
    const venue = await createVenue({ openTime: "00:00", closeTime: "24:00" });
    const courts = [];
    for (const name of ["S1", "S2", "S3"]) {
      courts.push(await createCourt(venue.id, w.pickleball.id, { name }));
    }
    const early: number[] = [];
    // 19 đơn trước nhóm (cùng sân S1, sáng 25/11)
    for (let i = 0; i < 19; i++) {
      const start = new Date(vn("2026-11-25", "00:00").getTime() + i * HOUR);
      early.push(
        (await mkB({ userId: w.KA.user.id, courtId: courts[0]!.id, startAt: start, minutes: 30 }))
          .id,
      );
    }
    const group: number[] = [];
    for (const c of courts) {
      group.push(
        (await mkB({ userId: w.KA.user.id, courtId: c.id, startAt: vn("2026-11-28", "18:00") })).id,
      );
    }
    const late = (
      await mkB({
        userId: w.KA.user.id,
        courtId: courts[0]!.id,
        startAt: vn("2026-11-29", "08:00"),
      })
    ).id;

    const p1 = await getList(w.QL.cookie, { venueId: venue.id, sort: "start_asc" });
    const p2 = await getList(w.QL.cookie, { venueId: venue.id, sort: "start_asc", page: 2 });
    expect([...idsOf(p1), ...idsOf(p2)]).toEqual([...early, ...group, late]);
    expect(idsOf(p1).slice(19)).toEqual([group[0]]);

    const d1 = await getList(w.QL.cookie, { venueId: venue.id, sort: "start_desc" });
    const d2 = await getList(w.QL.cookie, { venueId: venue.id, sort: "start_desc", page: 2 });
    expect(d1.body.meta.sort).toBe("start_desc");
    expect([...idsOf(d1), ...idsOf(d2)]).toEqual([
      late,
      ...[...group].reverse(),
      ...[...early].reverse(),
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-014, TC-015: cụm / sân ngừng, cụm không hợp lệ, SĐT rỗng", () => {
  it("TC-014", async () => {
    const x = await mkB({
      userId: w.KA.user.id,
      courtId: w.X1.id,
      startAt: vn("2026-11-28", "08:00"),
    });
    const a3 = await mkB({
      userId: w.KA.user.id,
      courtId: w.A3.id,
      startAt: vn("2026-11-27", "08:00"),
    });
    await mkB({ userId: w.KA.user.id, courtId: w.B1.id, startAt: vn("2026-11-27", "08:00") });

    const rx = await getList(w.QL.cookie, { venueId: w.X.id });
    expect(idsOf(rx)).toContain(x.id);
    expect((rx.body.data as Item[]).find((i) => i.id === x.id)?.["venue"]).toMatchObject({
      isActive: false,
    });
    const ra3 = await getList(w.QL.cookie, { venueId: w.A.id, courtId: w.A3.id });
    expect(idsOf(ra3)).toEqual([a3.id]);
    expect((ra3.body.data as Item[])[0]?.["court"]).toMatchObject({ isActive: false });
    for (const q of [
      { venueId: w.A.id, courtId: w.B1.id },
      { venueId: 2147483647 },
      { venueId: w.E.id },
    ]) {
      const res = await getList(w.QL.cookie, q);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    }
  });

  it("TC-015: khách không có SĐT → phone null", async () => {
    const d = await mkB({
      userId: w.KP.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-26", "08:00"),
    });
    const res = await getList(w.QL.cookie, { venueId: w.B.id, q: "Khách không số" });
    expect(res.status).toBe(200);
    expect((res.body.data as Item[]).find((i) => i.id === d.id)?.["customer"]).toEqual({
      name: "Khách không số",
      phone: null,
      contactMasked: false,
    });
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-062: vai trò đọc lại mỗi request", () => {
  it("ADMIN 200 → đổi CUSTOMER 403 ngay → đổi lại 200", async () => {
    const ql = await createCustomer({ role: Role.ADMIN });
    const cookie = await cookieFor(ql.user);
    expect((await getList(cookie)).status).toBe(200);
    await prisma.user.update({ where: { id: ql.user.id }, data: { role: Role.CUSTOMER } });
    const denied = await getList(cookie);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");
    await prisma.user.update({ where: { id: ql.user.id }, data: { role: Role.ADMIN } });
    expect((await getList(cookie)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
// people TC-065..TC-067 (Q8, TL-8, Q-QA-04, design people 2.13): lọc theo mã khách
describe("people: customerId", () => {
  let kb: Awaited<ReturnType<typeof createCustomer>>;
  let ka: Awaited<ReturnType<typeof createCustomer>>;
  let kbIds: number[];
  let kaId: number;
  let series: { series: { id: number }; ids: number[] };

  beforeAll(async () => {
    kb = await createCustomer({ name: "Đặng Minh Đức people" });
    ka = await createCustomer({ name: "Nguyễn People KA" });
    const rows = await Promise.all([
      mkB({ userId: kb.user.id, courtId: w.A1.id, startAt: vn("2026-11-10", "08:00") }),
      mkB({ userId: kb.user.id, courtId: w.A1.id, startAt: vn("2026-11-28", "08:00") }),
      mkB({ userId: kb.user.id, courtId: w.B1.id, startAt: vn("2026-12-20", "08:00") }),
      mkB({
        userId: kb.user.id,
        courtId: w.A1.id,
        startAt: vn("2026-11-29", "08:00"),
        status: CANCELLED,
      }),
    ]);
    kbIds = rows.map((r) => r.id);
    kaId = (await mkB({ userId: ka.user.id, courtId: w.A1.id, startAt: vn("2026-11-28", "10:00") }))
      .id;
    series = await mkR12(w, w.A2.id);
    await prisma.recurringBooking.update({
      where: { id: series.series.id },
      data: { userId: kb.user.id },
    });
    await prisma.booking.updateMany({
      where: { id: { in: series.ids } },
      data: { userId: kb.user.id },
    });
  });

  it("people TC-065: mọi đơn của khách, bỏ khoảng ngày, kết hợp status / venueId / q / sort, meta.customer", async () => {
    const all = [...kbIds, ...series.ids].sort((a, b) => a - b);
    const res = await getList(w.QL.cookie, { customerId: kb.user.id });
    expect(res.status).toBe(200);
    expect(idsOf(res).sort((a, b) => a - b)).toEqual(all);
    expect(res.body.meta.from).toBeNull();
    expect(res.body.meta.to).toBeNull();
    expect(res.body.meta.customer).toEqual({ id: kb.user.id, name: "Đặng Minh Đức people" });

    const ranged = await getList(w.QL.cookie, {
      customerId: kb.user.id,
      from: "2026-12-01",
      to: "2026-12-07",
    });
    expect(ranged.body.meta.total).toBe(all.length);
    const cancelled = await getList(w.QL.cookie, { customerId: kb.user.id, status: CANCELLED });
    expect((cancelled.body.data as Item[]).every((x) => x.status === CANCELLED)).toBe(true);
    expect(idsOf(cancelled)).toContain(kbIds[3]);
    const inB = await getList(w.QL.cookie, { customerId: kb.user.id, venueId: w.B.id });
    expect(idsOf(inB)).toEqual([kbIds[2]]);
    const q = await getList(w.QL.cookie, { customerId: kb.user.id, q: "Nguyễn People" });
    expect(idsOf(q)).toEqual([]);
    const desc = await getList(w.QL.cookie, { customerId: kb.user.id, sort: "start_desc" });
    const starts = (desc.body.data as Item[]).map((x) => x.startAt);
    expect([...starts].sort().reverse()).toEqual(starts);
    expect(idsOf(res)).not.toContain(kaId);
  });

  it("people TC-066: mã không phải khách → 200 rỗng, meta.customer null; sai dạng → 400", async () => {
    await mkB({ userId: w.QL.user.id, courtId: w.A1.id, startAt: vn("2026-11-27", "06:00") });
    for (const id of [999_999_999, w.NV.user.id, w.QL.user.id]) {
      const res = await getList(w.QL.cookie, { customerId: id });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
      expect(res.body.meta.customer).toBeNull();
    }
    for (const bad of ["abc", "0", "-1", "1.5"]) {
      const res = await getList(w.QL.cookie, { customerId: bad });
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.field)).toContain("customerId");
    }
  });

  it("people TC-067: id thắng; recurringId + customerId → AND, bỏ khoảng ngày; chuỗi khách khác → rỗng", async () => {
    const byId = await getList(w.QL.cookie, { id: kaId, customerId: kb.user.id });
    expect(idsOf(byId)).toEqual([kaId]);
    const same = await getList(w.QL.cookie, {
      recurringId: series.series.id,
      customerId: kb.user.id,
      from: "2026-12-01",
      to: "2026-12-07",
    });
    expect(idsOf(same).sort((a, b) => a - b)).toEqual([...series.ids].sort((a, b) => a - b));
    expect(same.body.meta.from).toBeNull();
    expect(same.body.meta.customer).toEqual({ id: kb.user.id, name: "Đặng Minh Đức people" });
    const other = await getList(w.QL.cookie, {
      recurringId: series.series.id,
      customerId: ka.user.id,
    });
    expect(other.status).toBe(200);
    expect(other.body.data).toEqual([]);
    expect(other.body.meta.total).toBe(0);
    const none = await getList(w.QL.cookie, {
      recurringId: series.series.id,
      customerId: 999_999_999,
    });
    expect(none.body.data).toEqual([]);
    expect(none.body.meta.customer).toBeNull();
  });
});

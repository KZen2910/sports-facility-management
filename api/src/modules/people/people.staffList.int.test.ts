import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  MISSING_ID,
  N0,
  type PeopleWorld,
  STAFF_KEYS,
  SL,
  assign,
  detailsOf,
  peopleWorld,
  person,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, createVenue, uid } from "../../../test/venueFixtures";

// people GET /api/admin/staff (test-cases mục 1): TC-001..TC-008, TC-094. Cần MySQL test.
// DB test có thể có vài tài khoản không phải của test (không xoá): đếm theo mức nền trước khi tạo.

type Item = { id: number; name: string; venues: Array<{ id: number; name: string }> };
const ids = (body: { data: Item[] }) => body.data.map((x) => x.id);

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

describe("people TC-001, TC-006: mặc định, phân trang, sắp xếp tất định", () => {
  it("people TC-001: 20 / trang, total đúng, trang vượt rỗng (không kẹp), không có ADMIN / CUSTOMER, no-store", async () => {
    const base = await prisma.user.count({ where: { role: Role.STAFF } });
    const run = `ZZ${uid()}`;
    for (let i = 0; i < 25 - (base + 0); i++) await person(Role.STAFF, `${run} NV ${i}`);
    const total = await prisma.user.count({ where: { role: Role.STAFF } });
    expect(total).toBeGreaterThanOrEqual(25);
    const p1 = await SL(w.QL.cookie);
    expect(p1.status).toBe(200);
    expect(p1.get("Cache-Control")).toBe("no-store");
    expect(p1.body.meta).toEqual({
      page: 1,
      pageSize: 20,
      total,
      totalPages: Math.ceil(total / 20),
    });
    expect(p1.body.data).toHaveLength(20);
    const p2 = await SL(w.QL.cookie, { page: 2 });
    const all = [...ids(p1.body), ...ids(p2.body)];
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(Math.min(total, 40));
    for (const p of [3, 1000]) {
      if (total > 40) continue;
      const res = await SL(w.QL.cookie, { page: p });
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.page).toBe(p);
      expect(res.body.meta.total).toBe(total);
    }
    for (const u of [w.QL, w.QL2, w.KA]) expect(all).not.toContain(u.user.id);
  });

  it("people TC-006: cùng tên → id tăng; nhóm qua biên trang không lặp, không mất", async () => {
    const run = `QS${uid()}`;
    for (let i = 0; i < 19; i++) await person(Role.STAFF, `${run} A ${String(i).padStart(2, "0")}`);
    const same = [];
    for (let i = 0; i < 3; i++)
      same.push((await person(Role.STAFF, `${run} Nguyễn Văn A`)).user.id);
    await person(Role.STAFF, `${run} Z1`);
    await person(Role.STAFF, `${run} Z2`);
    const p1 = await SL(w.QL.cookie, { q: run });
    const p2 = await SL(w.QL.cookie, { q: run, page: 2 });
    expect(p1.body.meta.total).toBe(24);
    const all = [...p1.body.data, ...p2.body.data] as Item[];
    expect(all.map((x) => x.id)).toHaveLength(24);
    const group = all.filter((x) => x.name.endsWith("Nguyễn Văn A")).map((x) => x.id);
    expect(group).toEqual(same);
    // Sắp name ASC theo collation của DB rồi id ASC
    expect(ids(p1.body).includes(same[0]!)).toBe(true);
  });
});

describe("people TC-002: hình dạng item", () => {
  it("đúng tập khoá, venues sắp theo tên, cụm ngừng isActive false, không lộ dữ liệu", async () => {
    const res = await SL(w.QL.cookie, { q: "Trần Bình" });
    const nv1 = (res.body.data as Item[]).find((x) => x.id === w.NV1.user.id);
    expect(Object.keys(nv1 ?? {}).sort()).toEqual(STAFF_KEYS);
    expect(nv1).toEqual({
      id: w.NV1.user.id,
      name: "Trần Bình",
      email: w.NV1.user.email,
      phone: "0912345678",
      isActive: true,
      createdAt: w.NV1.user.createdAt.toISOString(),
      contactMasked: false,
      venues: [{ id: w.A.id, name: w.A.name, isActive: true }],
    });
    const nv3 = (await SL(w.QL.cookie, { q: "Nhân viên Ngừng" })).body.data.find(
      (x: Item) => x.id === w.NV3.user.id,
    );
    expect(nv3.isActive).toBe(false);
    expect(nv3.phone).toBeNull();
    // "<run> Cụm ABC" < "<run> Hoàng Hôn"
    expect(nv3.venues).toEqual([
      { id: w.A.id, name: w.A.name, isActive: true },
      { id: w.X.id, name: w.X.name, isActive: false },
    ]);
    const none = await person(Role.STAFF, `Không cụm ${uid()}`);
    const item = (await SL(w.QL.cookie, { q: none.user.name })).body.data[0];
    expect(item.venues).toEqual([]);
    const json = JSON.stringify(res.body);
    for (const k of ["passwordHash", "tokenVersion", '"role"', "password_hash"]) {
      expect(json).not.toContain(k);
    }
  });
});

describe("people TC-003, TC-004, TC-007, TC-008: lọc và tìm", () => {
  it("people TC-003: kết hợp q + status + venueId (AND)", async () => {
    const run = uid();
    const C = await createVenue({ name: `QA${run} Cụm lọc` });
    const D = await createVenue({ name: `QA${run} Cụm khác` });
    const mk = async (name: string, active: boolean, venue: number) => {
      const p = await person(Role.STAFF, `${run} ${name}`, { isActive: active });
      await assign(p.user.id, [venue]);
      return p.user.id;
    };
    const leAn = await mk("Lê An", false, C.id);
    const leAn2 = await mk("Lê An 2", true, C.id);
    const hoangAn = await mk("Hoàng An", false, D.id);
    const binh = await mk("Bình", false, C.id);
    const maiLan = await mk("Mai Lan", false, C.id);
    const get = async (query: Record<string, unknown>) =>
      ids((await SL(w.QL.cookie, { q: `${run} `, ...query })).body).sort((a, b) => a - b);
    const sort = (xs: number[]) => [...xs].sort((a, b) => a - b);
    // q = "<run> " gộp thành "<run>" → khớp mọi người của lần này; thêm "an" bằng q riêng
    const all = await get({});
    expect(all).toEqual(sort([leAn, leAn2, hoangAn, binh, maiLan]));
    const q = async (query: Record<string, unknown>) =>
      ids((await SL(w.QL.cookie, query)).body)
        .filter((x) => all.includes(x))
        .sort((a, b) => a - b);
    expect(await q({ q: "an", status: "INACTIVE", venueId: C.id })).toEqual(sort([leAn, maiLan]));
    expect(await q({ q: "an", status: "INACTIVE" })).toEqual(sort([leAn, hoangAn, maiLan]));
    expect(await q({ q: "an", venueId: C.id })).toEqual(sort([leAn, leAn2, maiLan]));
    expect(await q({ status: "INACTIVE", venueId: C.id })).toEqual(sort([leAn, binh, maiLan]));
    expect(await q({ status: "ACTIVE", venueId: C.id })).toEqual([leAn2]);
  });

  it("people TC-004: họ tên / email / SĐT, chuẩn hoá, thoát % _", async () => {
    const run = uid();
    const pct = await person(Role.STAFF, `Phần Trăm ${run}`);
    await prisma.user.update({
      where: { id: pct.user.id },
      data: { email: `test-50%_off-${run}@test.local` },
    });
    const has = async (q: string, id: number) =>
      ids((await SL(w.QL.cookie, { q })).body).includes(id);
    for (const q of [
      "Trần",
      "TRẦN BÌNH",
      w.NV1.user.email.slice(5, 20),
      "0912 345",
      "+84912345",
      "84912345678",
      "  Bình  ",
      "Trần   Bình",
    ]) {
      expect(await has(q, w.NV1.user.id)).toBe(true);
    }
    const p = await SL(w.QL.cookie, { q: "50%_off" });
    expect(ids(p.body)).toEqual([pct.user.id]);
    for (const q of ["%%", "__", "' OR 1=1 --"]) {
      const res = await SL(w.QL.cookie, { q });
      expect(res.status).toBe(200);
      expect(ids(res.body)).not.toContain(w.NV1.user.id);
    }
  });

  it("people TC-005: query sai → 400 đúng trường, câu tiếng Việt; page=1000 → 200", async () => {
    const cases: Array<[Record<string, unknown>, string, string?]> = [
      [{ q: "a" }, "q", "Nhập ít nhất 2 ký tự"],
      [{ q: "x".repeat(101) }, "q", "Tối đa 100 ký tự"],
      [{ status: "abc" }, "status"],
      [{ status: "active" }, "status"],
      [{ venueId: "0" }, "venueId"],
      [{ venueId: "2147483648" }, "venueId"],
      [{ page: "0" }, "page"],
      [{ page: "1.5" }, "page"],
      [{ page: "1001" }, "page"],
      [{ status: ["ACTIVE", "INACTIVE"] }, "status"],
    ];
    for (const [query, field, message] of cases) {
      const res = await SL(w.QL.cookie, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      const d = detailsOf(res).find((x) => x.field === field);
      expect(d).toBeDefined();
      if (message) expect(d?.message).toBe(message);
    }
    expect((await SL(w.QL.cookie, { page: "1000" })).status).toBe(200);
  });

  it("people TC-007: cụm ngừng vẫn lọc được; cụm không tồn tại / không ai gán → 200 rỗng", async () => {
    expect(ids((await SL(w.QL.cookie, { venueId: w.X.id })).body)).toEqual([w.NV3.user.id]);
    const empty = await createVenue();
    for (const venueId of [MISSING_ID, empty.id]) {
      const res = await SL(w.QL.cookie, { venueId });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
  });

  it("people TC-008: rỗng → total 0, totalPages 0, page 1 (lọc không khớp ai)", async () => {
    const res = await SL(w.QL.cookie, { q: `không-ai-${uid()}` });
    expect(res.body).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
  });

  it("people TC-094: tham số lạ bị bỏ", async () => {
    expect((await SL(w.QL.cookie, { foo: "1" })).status).toBe(200);
  });
});

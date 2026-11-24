import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  CD,
  CL,
  CUSTOMER_KEYS,
  HOUR,
  MINUTE,
  N0,
  type PeopleWorld,
  detailsOf,
  mkB,
  mkKB6,
  peopleWorld,
  person,
  plus,
  vn,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, uid } from "../../../test/venueFixtures";

// people GET /api/admin/customers (test-cases mục 6): TC-040..TC-047 (phần danh sách), TC-008 (khách).

type Stats = { bookedCount: number; upcomingCount: number; lastPlayedAt: string | null };
type Item = { id: number; name: string; createdAt: string; stats: Stats };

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

const ids = (body: { data: Item[] }) => body.data.map((x) => x.id);
// Khách có tên chứa `run` (tìm bằng q) để tách khỏi dữ liệu khác trong DB test
const customers = async (run: string, n: number, name = (i: number) => `${run} K${i}`) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await person(Role.CUSTOMER, name(i)));
  return out;
};
const itemOf = async (id: number, q: string, sort?: string) => {
  const res = await CL(w.QL.cookie, { q, ...(sort ? { sort } : {}) });
  return (res.body.data as Item[]).find((x) => x.id === id);
};

describe("people TC-040, TC-042: mặc định, sắp, phân trang", () => {
  it("people TC-040: 45 khách, created_desc, cùng createdAt → id DESC, meta đủ, không NV / QL, no-store", async () => {
    const run = `C${uid()}`;
    const list = await customers(run, 45);
    for (const [i, c] of list.entries()) {
      await prisma.user.update({
        where: { id: c.user.id },
        data: { createdAt: new Date(Date.UTC(2026, 0, 1) + (i === 44 ? 43 : i) * HOUR) },
      });
    }
    const p1 = await CL(w.QL.cookie, { q: run });
    expect(p1.status).toBe(200);
    expect(p1.get("Cache-Control")).toBe("no-store");
    expect(p1.body.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 45,
      totalPages: 3,
      sort: "created_desc",
      serverTime: N0.toISOString(),
    });
    const p3 = await CL(w.QL.cookie, { q: run, page: 3 });
    const p4 = await CL(w.QL.cookie, { q: run, page: 4 });
    expect(p3.body.data).toHaveLength(5);
    expect(p4.body.data).toEqual([]);
    const all = [
      ...ids(p1.body),
      ...ids((await CL(w.QL.cookie, { q: run, page: 2 })).body),
      ...ids(p3.body),
    ];
    const expected = [...list]
      .map((c, i) => ({ id: c.user.id, t: i === 44 ? 43 : i }))
      .sort((a, b) => b.t - a.t || b.id - a.id)
      .map((x) => x.id);
    expect(all).toEqual(expected);
    // Không có nhân viên / quản lý trong danh sách mặc định
    const def = ids((await CL(w.QL.cookie)).body);
    for (const u of [w.NV1, w.QL]) expect(def).not.toContain(u.user.id);
  });

  it("people TC-042: name_asc, upcoming_desc (0 đơn cuối), hợp 2 trang đủ 25 id", async () => {
    const run = `S${uid()}`;
    const list = await customers(run, 25, (i) => `${run} ${["Bình", "An", "Châu"][i % 3]}`);
    for (const [i, c] of list.entries()) {
      for (let k = 0; k < i % 5; k++) {
        await mkB({
          userId: c.user.id,
          courtId: w.A1.id,
          startAt: vn(`2026-12-0${k + 1}`, "08:00"),
        });
      }
    }
    for (const sort of ["created_desc", "name_asc", "upcoming_desc"]) {
      const a = await CL(w.QL.cookie, { q: run, sort });
      const b = await CL(w.QL.cookie, { q: run, sort, page: 2 });
      expect(a.body.meta.sort).toBe(sort);
      const items = [...a.body.data, ...b.body.data] as Item[];
      expect(new Set(items.map((x) => x.id)).size).toBe(25);
      if (sort === "name_asc") {
        const byName = (n: string) => ["An", "Bình", "Châu"].indexOf(n.split(" ")[1] ?? "");
        for (let i = 1; i < items.length; i++) {
          const p = items[i - 1]!;
          const c = items[i]!;
          expect(byName(p.name) < byName(c.name) || (p.name === c.name && p.id < c.id)).toBe(true);
        }
      }
      if (sort === "upcoming_desc") {
        for (let i = 1; i < items.length; i++) {
          const p = items[i - 1]!;
          const c = items[i]!;
          const pu = p.stats.upcomingCount;
          const cu = c.stats.upcomingCount;
          expect(pu > cu || (pu === cu && p.id < c.id)).toBe(true);
        }
        expect(items.at(-1)?.stats.upcomingCount).toBe(0);
      }
    }
  });

  it("people TC-008 (khách): không khớp → total 0, totalPages 0, page 1", async () => {
    const res = await CL(w.QL.cookie, { q: `khong-ai-${uid()}` });
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toMatchObject({ page: 1, total: 0, totalPages: 0 });
  });
});

describe("people TC-041, TC-045, TC-046, TC-047: số liệu", () => {
  it("people TC-041: KB6 → booked 10, upcoming 6, lastPlayedAt null; KA, KP; đúng tập khoá", async () => {
    const kb = await person(Role.CUSTOMER, `KB41 ${uid()}`);
    await mkKB6(w, kb.user.id);
    await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn("2026-11-28", "10:00") });
    const item = await itemOf(kb.user.id, kb.user.name);
    expect(Object.keys(item ?? {}).sort()).toEqual(CUSTOMER_KEYS);
    expect(item?.stats).toEqual({ bookedCount: 10, upcomingCount: 6, lastPlayedAt: null });
    expect((await itemOf(w.KA.user.id, "Nguyễn An"))?.stats).toEqual({
      bookedCount: 1,
      upcomingCount: 1,
      lastPlayedAt: null,
    });
    const kp = await itemOf(w.KP.user.id, "Khách không số");
    expect(kp?.stats).toEqual({ bookedCount: 0, upcomingCount: 0, lastPlayedAt: null });
    const json = JSON.stringify(await CL(w.QL.cookie, { q: "Khách" }).then((r) => r.body));
    for (const k of ["passwordHash", "tokenVersion", '"role"', "totalSpent"]) {
      expect(json).not.toContain(k);
    }
  });

  it("people TC-045: biên now tới mili giây (CL và CD cùng giá trị)", async () => {
    const run = uid();
    const [k1, k2, k3, k4, k5] = await customers(`B${run}`, 5);
    const at = (ms: number) => plus(N0, ms);
    const { CONFIRMED, PENDING, CHECKED_IN } = BookingStatus;
    const mk = (userId: number, startAt: Date, status: BookingStatus) =>
      mkB({ userId, courtId: w.A1.id, startAt, status });
    await mk(k1!.user.id, at(1), CONFIRMED);
    await mk(k1!.user.id, at(0), CONFIRMED);
    await mk(k1!.user.id, at(-1), CONFIRMED);
    await mk(k1!.user.id, at(1), PENDING);
    await mk(k2!.user.id, at(0), PENDING);
    await mk(k3!.user.id, at(-1), CHECKED_IN);
    await mk(k4!.user.id, at(0), CHECKED_IN);
    await mk(k4!.user.id, at(-2 * HOUR), CHECKED_IN);
    await mk(k5!.user.id, at(1), CHECKED_IN);
    await mk(k5!.user.id, at(-HOUR), CONFIRMED);
    const expected: Array<[typeof k1, Stats, number]> = [
      [k1, { bookedCount: 4, upcomingCount: 2, lastPlayedAt: null }, 2],
      [k2, { bookedCount: 1, upcomingCount: 0, lastPlayedAt: null }, 1],
      [k3, { bookedCount: 1, upcomingCount: 0, lastPlayedAt: at(-1).toISOString() }, 1],
      [k4, { bookedCount: 2, upcomingCount: 0, lastPlayedAt: N0.toISOString() }, 2],
      [k5, { bookedCount: 2, upcomingCount: 0, lastPlayedAt: null }, 2],
    ];
    for (const [k, stats, past] of expected) {
      expect((await itemOf(k!.user.id, k!.user.name))?.stats).toEqual(stats);
      const d = await CD(w.QL.cookie, k!.user.id);
      expect(d.body.data.stats).toMatchObject({ ...stats, pastCount: past });
    }
  });

  it("people TC-046: chỉ 1 đơn CHECKED_IN sớm → booked 1, upcoming 0, past 1, lastPlayedAt null", async () => {
    const k = await person(Role.CUSTOMER, `K46 ${uid()}`);
    await mkB({
      userId: k.user.id,
      courtId: w.A1.id,
      startAt: plus(N0, 20 * MINUTE),
      status: BookingStatus.CHECKED_IN,
    });
    expect((await itemOf(k.user.id, k.user.name))?.stats).toEqual({
      bookedCount: 1,
      upcomingCount: 0,
      lastPlayedAt: null,
    });
    const s = (await CD(w.QL.cookie, k.user.id)).body.data.stats;
    expect(s.pastCount).toBe(1);
    expect(s.upcomingCount + s.pastCount).toBe(s.bookedCount);
  });

  it("people TC-047: lastPlayedAt chỉ tính CHECKED_IN (khách giữ sân ảo → null)", async () => {
    const kc = await person(Role.CUSTOMER, `KC47 ${uid()}`);
    const kd = await person(Role.CUSTOMER, `KD47 ${uid()}`);
    const { CONFIRMED, PENDING, CHECKED_IN, CANCELLED } = BookingStatus;
    const mk = (userId: number, date: string, time: string, status: BookingStatus) =>
      mkB({ userId, courtId: w.A1.id, startAt: vn(date, time), status });
    await mk(kc.user.id, "2026-11-20", "18:00", CHECKED_IN);
    await mk(kc.user.id, "2026-11-23", "18:00", CONFIRMED);
    await mk(kc.user.id, "2026-11-22", "18:00", PENDING);
    await mk(kc.user.id, "2026-11-23", "20:00", CANCELLED);
    await mk(kc.user.id, "2026-11-28", "18:00", CONFIRMED);
    await mk(kd.user.id, "2026-11-23", "18:00", CONFIRMED);
    await mk(kd.user.id, "2026-11-22", "18:00", PENDING);
    for (const sort of ["created_desc", "name_asc", "upcoming_desc"]) {
      expect((await itemOf(kc.user.id, kc.user.name, sort))?.stats).toEqual({
        bookedCount: 4,
        upcomingCount: 1,
        lastPlayedAt: "2026-11-20T11:00:00.000Z",
      });
    }
    const c = (await CD(w.QL.cookie, kc.user.id)).body.data.stats;
    expect(c).toMatchObject({ pastCount: 3, lastPlayedAt: "2026-11-20T11:00:00.000Z" });
    const d = (await CD(w.QL.cookie, kd.user.id)).body.data.stats;
    expect(d).toMatchObject({ bookedCount: 2, pastCount: 2, lastPlayedAt: null });
    expect((await itemOf(kd.user.id, kd.user.name))?.stats.lastPlayedAt).toBeNull();
  });
});

describe("people TC-043, TC-044: tìm, lọc, query sai", () => {
  it("people TC-043: tìm SĐT / tên / email, thoát %_, lọc INACTIVE, kết hợp sort", async () => {
    const has = async (q: string, id: number, extra: Record<string, unknown> = {}) =>
      ids((await CL(w.QL.cookie, { q, ...extra })).body).includes(id);
    expect(await has("0901", w.KA.user.id)).toBe(true);
    expect(await has("+84901", w.KA.user.id)).toBe(true);
    expect(await has("Nguyễn An", w.KA.user.id)).toBe(true);
    expect(await has("NGUYỄN AN", w.KA.user.id)).toBe(true);
    expect(await has(w.KA.user.email.slice(5, 20), w.KA.user.id)).toBe(true);
    const pct = await person(Role.CUSTOMER, `Phần Trăm ${uid()}`);
    await prisma.user.update({
      where: { id: pct.user.id },
      data: { email: `test-50%_off-${uid()}@test.local` },
    });
    expect(ids((await CL(w.QL.cookie, { q: "50%_off" })).body)).toEqual([pct.user.id]);
    expect(await has("%%", w.KA.user.id)).toBe(false);
    const inactive = await CL(w.QL.cookie, { status: "INACTIVE", q: "Khách Ngừng" });
    expect(ids(inactive.body)).toEqual([w.KN.user.id]);
    const combo = await CL(w.QL.cookie, {
      q: "Nguyễn An",
      status: "ACTIVE",
      sort: "upcoming_desc",
    });
    expect(combo.body.meta.total).toBe(combo.body.data.length);
    expect(ids(combo.body)).toContain(w.KA.user.id);
  });

  it("people TC-044: q / status / page / sort sai → 400 đúng trường; venueId lạ bị bỏ", async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ q: "a" }, "q"],
      [{ status: "abc" }, "status"],
      [{ page: "0" }, "page"],
      [{ sort: "abc" }, "sort"],
      [{ sort: "created_asc" }, "sort"],
      [{ sort: "" }, "sort"],
    ];
    for (const [query, field] of cases) {
      const res = await CL(w.QL.cookie, query);
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.field)).toContain(field);
    }
    expect((await CL(w.QL.cookie, { venueId: 1, foo: "bar" })).status).toBe(200);
  });
});

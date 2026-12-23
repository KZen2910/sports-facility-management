import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
} from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { listMine } from "../../../test/meFixtures";
import {
  NOW,
  cancelSeries,
  getPreview,
  postRecurring,
  s8,
  seriesBody,
  vn,
} from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// recurring TC-054, TC-067, TC-095 (design 2.4 bước 8, 2.7, 2.8, mục 3; TB-2, C-1): log câu SQL
// thật và EXPLAIN. Thay prisma dùng chung bằng client cùng adapter nhưng bật log "query" (như
// me.query.int.test.ts).
const { queries } = vi.hoisted(() => ({ queries: [] as { query: string; params: string }[] }));

// Thông báo (email, trong web) chạy nền và đọc / ghi DB; tắt để không lọt vào khoảng ghi log SQL
vi.mock("../notifications/notify", () => ({
  notify: () => undefined,
  notifyAfter: () => undefined,
}));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push({ query: e.query, params: e.params });
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const norm = (q: string) => q.replace(/\s+/g, " ").trim();
const table = (name: string) => "(?:`[^`]+`\\.)?`?" + name + "`?";
const selectsFrom = (q: string, name: string) =>
  new RegExp("^select\\b.*\\bfrom\\s+" + table(name) + "(\\s|$)", "i").test(norm(q));
const updates = (q: string, name: string) =>
  new RegExp("^update\\s+" + table(name) + "\\s+set\\b", "i").test(norm(q));
const inserts = (q: string, name: string) =>
  new RegExp("^insert\\s+into\\s+" + table(name), "i").test(norm(q));

// Câu tìm trùng của khoảng bao (booking.overlap.ts)
const OVERLAP_INDEX = "bookings_court_id_start_at_end_at_status_idx";

const isOverlapQuery = (q: string) =>
  selectsFrom(q, "bookings") &&
  /`court_id` = \?/.test(q) &&
  /`start_at` < \?/.test(q) &&
  /`start_at` > \?/.test(q) &&
  /`end_at` > \?/.test(q);

// Chạy lại một câu đã log dưới dạng EXPLAIN (tham số thời điểm ISO → literal DATETIME của MySQL)
type ExplainRow = { table: string | null; type: string | null; key: string | null };
const explain = async (logged: { query: string; params: string }): Promise<ExplainRow[]> => {
  const params = (JSON.parse(logged.params) as unknown[]).map((p) =>
    typeof p === "string" && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(p)
      ? p.replace("T", " ").replace("Z", "")
      : p,
  );
  // Bỏ LIMIT / OFFSET (không ảnh hưởng kế hoạch)
  return prisma.$queryRawUnsafe<ExplainRow[]>(`EXPLAIN ${logged.query}`, ...params);
};

// Thêm dữ liệu nền để kế hoạch truy vấn giống thật (bảng gần rỗng thì MySQL có thể quét toàn bảng)
const seedNoise = async (courtId: number, userId: number) => {
  const rows = [];
  for (let d = 0; d < 120; d++) {
    for (const h of [6, 9, 12, 15, 20]) {
      const start = new Date(Date.UTC(2026, 6, 1 + d, h - 7));
      rows.push({
        userId,
        courtId,
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        totalPrice: "100000",
        status: "CONFIRMED" as const,
      });
    }
  }
  await prisma.booking.createMany({ data: rows });
  // Chuỗi cũ (đã kết thúc) của cùng khách nền: bảng recurring_bookings không gần rỗng
  await prisma.recurringBooking.createMany({
    data: Array.from({ length: 200 }, (_, d) => ({
      userId,
      courtId,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:00",
      startDate: new Date(Date.UTC(2026, 0, 1 + d)),
      weeks: 2,
      createdAt: new Date(Date.UTC(2026, 0, 1 + d)),
    })),
  });
  await prisma.$executeRawUnsafe("ANALYZE TABLE bookings, recurring_bookings");
};

describe("TC-095: một câu tìm trùng, thứ tự khoá, INSERT nhiều dòng, index", () => {
  it("R 201: courts FOR UPDATE → users FOR UPDATE → 1 SELECT khoảng bao (range trên index sân) → đếm 8b → 1 INSERT bookings", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    await seedNoise(a.s1.id, ka.user.id);
    await seedNoise(a.s2.id, ka.user.id);
    const kb = await createCustomer();
    queries.length = 0;
    const res = await postRecurring(kb.cookie, s8(a.s1.id));
    expect(res.status).toBe(201);
    const qs = queries.map((x) => norm(x.query));

    // Sau requireAuth (đọc users), câu đầu tiên của transaction là khoá sân
    const lockIdx = qs.findIndex((q) =>
      /FROM courts c .* FOR UPDATE OF c FOR SHARE OF v, s$/i.test(q),
    );
    expect(lockIdx).toBeGreaterThan(0);
    // Câu khoá khách đọc thêm is_active (people ADR-0012, lockActiveCustomer)
    expect(qs[lockIdx + 1]).toMatch(
      /^SELECT id, is_active AS isActive FROM users WHERE id = \? FOR UPDATE$/i,
    );
    const overlap = queries.filter((x) => isOverlapQuery(x.query));
    expect(overlap).toHaveLength(1);
    expect(qs.indexOf(norm(overlap[0]!.query))).toBe(lockIdx + 2);
    expect(overlap[0]!.query).toMatch(/`status` IN \(\?,\?,\?\)/);
    expect(overlap[0]!.query).not.toMatch(/FOR UPDATE|\bOR\b/i);
    // Không có câu nào khoá bookings
    for (const q of qs.filter((x) => selectsFrom(x, "bookings")))
      expect(q).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    // INSERT bookings đúng 1 câu, nhiều dòng
    const insertBookings = qs.filter((q) => inserts(q, "bookings"));
    expect(insertBookings).toHaveLength(1);
    expect(insertBookings[0]!.match(/\(\?,/g)).toHaveLength(8);

    // TB-2: index mới có status, vẫn quét theo khoảng
    const plan = await explain(overlap[0]!);
    expect(plan[0]).toMatchObject({ key: OVERLAP_INDEX, type: "range" });

    // 8b, 8c: EXISTS trên recurring_bookings(user_id, …) + bookings(recurring_id). 8c nối thêm
    // courts theo khoá chính (lọc venue_id).
    const counts = queries.filter((x) =>
      /^SELECT COUNT\(\*\).* FROM `recurring_bookings`.* WHERE .*EXISTS/i.test(norm(x.query)),
    );
    expect(counts).toHaveLength(2);
    for (const c of counts) {
      const keys = (await explain(c)).map((r) => r.key);
      expect(keys).toContain("recurring_bookings_user_id_created_at_idx");
      expect(keys).toContain("bookings_recurring_id_fkey");
    }
    expect(counts[0]!.query).not.toMatch(/`venue_id`/);
    expect(counts[1]!.query).toMatch(/`venue_id` = \?/);

    // 8d: đếm chuỗi tạo trong 24 giờ – range trên (user_id, created_at)
    const count8d = queries.find((x) =>
      /FROM `recurring_bookings` WHERE .*`created_at` > \?/i.test(norm(x.query)),
    );
    expect(count8d).toBeDefined();
    const plan8d = await explain(count8d!);
    expect(plan8d[0]).toMatchObject({ key: "recurring_bookings_user_id_created_at_idx" });
    expect(["range", "ref"]).toContain(plan8d[0]!.type);
    // Thứ tự: tìm trùng → 8b → 8c → 8d → giá
    const at = (q: { query: string }) => queries.indexOf(q as (typeof queries)[number]);
    expect(at(overlap[0]!)).toBeLessThan(at(counts[0]!));
    expect(at(counts[1]!)).toBeLessThan(at(count8d!));
  });

  it("TB-2: câu tìm trùng của ĐẶT MỘT LẦN dùng index (court_id, start_at, end_at, status), range", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    await seedNoise(a.s1.id, ka.user.id);
    await seedNoise(a.s2.id, ka.user.id);
    const kb = await createCustomer();
    queries.length = 0;
    const res = await postBookingBody(kb.cookie, bookingBody(a.s1.id, "2026-11-17", "18:00"));
    expect(res.status).toBe(201);
    const single = queries.filter(
      (x) =>
        selectsFrom(x.query, "bookings") &&
        /`court_id` = \?/.test(x.query) &&
        /`status` IN \(\?,\?,\?\)/.test(x.query) &&
        /`start_at` < \?/.test(x.query) &&
        /`end_at` > \?/.test(x.query),
    );
    expect(single).toHaveLength(1);
    const plan = await explain(single[0]!);
    expect(plan[0]).toMatchObject({ key: OVERLAP_INDEX, type: "range" });
  });

  it("P dùng cùng câu tìm trùng, không transaction, không FOR UPDATE", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    queries.length = 0;
    const res = await getPreview(ka.cookie, { ...s8(a.s1.id), weeks: "8" });
    expect(res.status).toBe(200);
    expect(queries.filter((x) => isOverlapQuery(x.query))).toHaveLength(1);
    for (const x of queries) expect(x.query).not.toMatch(/FOR UPDATE|FOR SHARE|COMMIT/i);
  });

  it("SHOW INDEX: index tìm trùng có status, index riêng court_id, (user_id, created_at); khoá ngoại còn đủ", async () => {
    const names = async (t: string) =>
      (await prisma.$queryRawUnsafe<{ Key_name: string }[]>(`SHOW INDEX FROM ${t}`)).map(
        (r) => r.Key_name,
      );
    expect(await names("recurring_bookings")).toEqual(
      expect.arrayContaining([
        "recurring_bookings_user_id_created_at_idx",
        "recurring_bookings_court_id_fkey",
      ]),
    );
    const bookingIdx = await names("bookings");
    expect(bookingIdx).toEqual(
      expect.arrayContaining([
        "bookings_recurring_id_fkey",
        "bookings_court_id_idx",
        OVERLAP_INDEX,
        "bookings_user_id_start_at_idx",
      ]),
    );
    expect(bookingIdx).not.toContain("bookings_court_id_start_at_end_at_idx");
    // Migration viết tay không được làm mất khoá ngoại (Prisma sinh DROP FOREIGN KEY)
    const fks = await prisma.$queryRawUnsafe<{ name: string }[]>(
      `SELECT CONSTRAINT_NAME AS name FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN ('bookings', 'recurring_bookings')`,
    );
    expect(fks.map((f) => f.name)).toEqual(
      expect.arrayContaining([
        "bookings_court_id_fkey",
        "bookings_user_id_fkey",
        "bookings_recurring_id_fkey",
        "recurring_bookings_user_id_fkey",
        "recurring_bookings_court_id_fkey",
      ]),
    );
  });
});

describe("TC-054: GET /api/me/bookings chỉ thêm 1 câu GROUP BY khi trang có buổi định kỳ", () => {
  it("không có buổi định kỳ → không GROUP BY; có 2 chuỗi → đúng 1 GROUP BY có user_id", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    await postRecurring(ka.cookie, seriesBody(a.s1.id, "2026-11-16", "10:00", 60, 2)).then((r) =>
      expect(r.status).toBe(201),
    );
    const kb = await createCustomer();
    queries.length = 0;
    expect((await listMine(kb.cookie)).status).toBe(200);
    expect(queries.filter((x) => /GROUP BY/i.test(x.query))).toHaveLength(0);

    // Cụm khác: mỗi cụm tối đa 1 chuỗi đang hoạt động (C-1)
    const b = await clusterA();
    await postRecurring(ka.cookie, seriesBody(b.s1.id, "2026-11-16", "12:00", 60, 3)).then((r) =>
      expect(r.status).toBe(201),
    );
    queries.length = 0;
    const res = await listMine(ka.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(5);
    const groups = queries.filter((x) => /GROUP BY/i.test(x.query));
    expect(groups).toHaveLength(1);
    expect(groups[0]!.query).toMatch(/`user_id` = \?/);
    expect(groups[0]!.query).toMatch(/GROUP BY `bookings`\.`recurring_id`/);
  });
});

describe("TC-067: huỷ chuỗi = đọc thường + đúng 1 UPDATE theo khoá chính", () => {
  it("thành công: SELECT chuỗi (id, user_id) → 1 UPDATE id IN … recurring_id … user_id … status IN … start_at >= …; EXPLAIN key PRIMARY; không khoá", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    await seedNoise(a.s1.id, ka.user.id);
    const created = await postRecurring(ka.cookie, s8(a.s1.id));
    vi.setSystemTime(vn("2026-11-23", "20:00"));
    const cookie = await cookieFor(ka.user);
    queries.length = 0;
    const res = await cancelSeries(cookie, created.body.data.id);
    expect(res.status).toBe(200);
    const qs = queries.map((x) => norm(x.query));
    const updIdx = qs.findIndex((q) => updates(q, "bookings"));
    expect(qs.filter((q) => /^update\b/i.test(q))).toHaveLength(1);
    const before = qs.slice(0, updIdx);
    expect(
      before.some(
        (q) =>
          selectsFrom(q, "recurring_bookings") &&
          /`recurring_bookings`\.`id` = \?/.test(q) &&
          /`recurring_bookings`\.`user_id` = \?/.test(q),
      ),
    ).toBe(true);
    const where = qs[updIdx]!.split(/\bwhere\b/i)[1] ?? "";
    for (const part of [
      /`id` IN \(\?(,\?)*\)/,
      /`recurring_id` = \?/,
      /`user_id` = \?/,
      /`status` IN \(\?,\?\)/,
      /`start_at` >= \?/,
    ]) {
      expect(where).toMatch(part);
    }
    for (const q of qs) {
      expect(q).not.toMatch(/FOR UPDATE|FOR SHARE/i);
      expect(selectsFrom(q, "courts") && /FOR/i.test(q)).toBe(false);
    }
    expect(qs.some((q) => updates(q, "courts") || updates(q, "users"))).toBe(false);
    // SELECT sau UPDATE chỉ đọc lại
    for (const q of qs.slice(updIdx + 1)) expect(q).toMatch(/^select\b/i);

    const plan = await explain(queries[updIdx]!);
    expect(plan[0]).toMatchObject({ key: "PRIMARY", type: "range" });
  });

  it("422 trước bước ghi: không có UPDATE", async () => {
    const ka = await createCustomer();
    const a = await clusterA();
    const created = await postRecurring(ka.cookie, s8(a.s1.id));
    expect((await cancelSeries(ka.cookie, created.body.data.id)).status).toBe(200);
    queries.length = 0;
    const res = await cancelSeries(ka.cookie, created.body.data.id);
    expect(res.status).toBe(422);
    expect(queries.some((x) => /^update\b/i.test(norm(x.query)))).toBe(false);
  });
});

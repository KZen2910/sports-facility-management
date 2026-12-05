import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import type { Prisma } from "../../generated/prisma/client";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  D31,
  NOW_EXPORT,
  bookingRow,
  exportApp,
  exportWorld,
  getExport,
  insertBookings,
  listen,
  queryString,
  rawGet,
  sleep,
  waitFor,
} from "../../../test/exportFixtures";
import { cleanupVenueData, createCourt, createVenue, uid } from "../../../test/venueFixtures";
import { exportLock } from "./exports.lock";
import { createExportLock } from "./exports.lock";

// excel-export TC-E06, TC-E10, TC-G09 (không IN ()), TC-G11 (không thêm câu user_id IN), TC-I02, TC-I12,
// TC-K03 (EXPLAIN): đếm và đọc các câu SQL thật bằng client có log "query" (như dashboard.perf).
const { queries, logged } = vi.hoisted(() => ({
  queries: [] as string[],
  logged: [] as Array<{ query: string; params: string }>,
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
    queries.push(e.query);
    logged.push({ query: e.query, params: e.params });
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

let w: ExportWorld;
let venue: { id: number };
const Q = () => ({ from: D1, to: D31, venueId: venue.id });
const QS = () => queryString(Q());

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  venue = await createVenue({ name: `QA SQL ${uid()}` });
  const court = await createCourt(venue.id, w.sport.id, { name: "Sân Q" });
  await insertBookings(
    Array.from({ length: 300 }, (_, k) =>
      bookingRow({
        userId: w.KA.user.id,
        courtId: court.id,
        date: `2026-12-${String((k % 28) + 1).padStart(2, "0")}`,
        time: `${String(6 + (k % 15)).padStart(2, "0")}:00`,
        status: BookingStatus.CONFIRMED,
      }),
    ),
  );
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_EXPORT);
  queries.length = 0;
  logged.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  exportLock.reset();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const sqlOnBookings = () => queries.filter((q) => /\bbookings\b/i.test(q));

describe("excel-export TC-E06: 403 không chạm bảng đơn / cụm", () => {
  it("khách hàng bị chặn trước mọi câu đọc dữ liệu báo cáo", async () => {
    const khach = await createCustomer();
    queries.length = 0;
    expect((await getExport(khach.cookie, Q())).status).toBe(403);
    expect(sqlOnBookings()).toEqual([]);
    expect(queries.some((q) => /\bvenues\b/i.test(q))).toBe(false);
  });
});

describe("excel-export TC-E10: chỉ đọc", () => {
  it("chỉ SELECT / transaction; không FOR UPDATE, không LOCK IN SHARE MODE, không ghi", async () => {
    const tables = [
      "users",
      "bookings",
      "tasks",
      "recurring_bookings",
      "price_rules",
      "venues",
      "courts",
      "sports",
    ];
    const count = () =>
      Promise.all(
        tables.map(async (t) =>
          Number(
            (
              await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT COUNT(*) AS n FROM ${t}`)
            )[0]?.n,
          ),
        ),
      );
    const before = await count();
    queries.length = 0;
    for (let k = 0; k < 3; k++) expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
    const sql = queries.map((q) => q.trim().toUpperCase());
    expect(sql.length).toBeGreaterThan(10);
    for (const q of sql) {
      expect(q, q).not.toMatch(/^(INSERT|UPDATE|DELETE|REPLACE|TRUNCATE|ALTER|DROP|CREATE)\b/);
      expect(q, q).not.toMatch(/FOR UPDATE|LOCK IN SHARE MODE|FOR SHARE/);
    }
    expect(sql.some((q) => q.startsWith("SELECT"))).toBe(true);
    expect(await count()).toEqual(before);
  });
});

describe("excel-export TC-I02/TC-G11: câu SQL theo từng tình huống", () => {
  it("422: chỉ có câu đếm, không có câu doanh thu / lô sau đó", async () => {
    queries.length = 0;
    const res = await getExport(w.QL.cookie, Q(), exportApp({ maxRows: 10 }));
    expect(res.status).toBe(422);
    expect(queries.filter((q) => /COUNT\(/i.test(q) && /bookings/i.test(q)).length).toBeGreaterThan(
      0,
    );
    expect(queries.some((q) => /SUM\(b\.total_price\)/i.test(q))).toBe(false);
    expect(queries.some((q) => /ORDER BY .*start_at/i.test(q) && /LIMIT/i.test(q))).toBe(false);
  });

  it("Quản lý thường: không câu nào có điều kiện user_id IN (…)", async () => {
    queries.length = 0;
    expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
    const withScope = queries.filter((q) => /user_id\s+IN/i.test(q) || /`user_id`\s+IN/i.test(q));
    expect(withScope).toEqual([]);
  });

  it("MỘT transaction REPEATABLE READ cho cả lần xuất", async () => {
    const spy = vi.spyOn(prisma, "$transaction");
    try {
      expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
      const exportTx = spy.mock.calls.filter(
        (c) =>
          (c[1] as { isolationLevel?: string } | undefined)?.isolationLevel === "RepeatableRead",
      );
      expect(exportTx).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("excel-export TC-I12: client ngắt → dừng đọc lô, nhả khoá, log CLIENT_CLOSED", () => {
  it("số câu SELECT lô dừng tăng", async () => {
    const lock = createExportLock();
    let batches = 0;
    const app = exportApp({
      lock,
      batchSize: 10,
      hooks: {
        beforeBatch: async () => {
          batches++;
          await sleep(25);
        },
      },
    });
    const { port, close } = await listen(app);
    const logs = captureLogs();
    try {
      const request = rawGet(port, `/api/admin/exports/bookings${QS()}`, w.QL.cookie, {
        onChunk: () => true,
      });
      await request.done;
      const atCut = batches;
      await waitFor(() => lock.size === 0);
      await sleep(400);
      expect(batches).toBeLessThanOrEqual(atCut + 1);
      expect(batches).toBeLessThan(25); // 300 đơn / 10 = 30 lô nếu không dừng
      const entry = logs.entries().find((e) => e["event"] === "excel_export");
      expect(entry).toMatchObject({ result: "CLIENT_CLOSED" });
      // transaction đã rollback, kết nối trả về pool: lần xuất sau chạy bình thường
      expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
    } finally {
      logs.stop();
      await close();
    }
  });
});

// EXPLAIN chính câu SQL Prisma đã sinh khi xuất (lấy từ log "query" + tham số), không phải bản viết tay
describe("excel-export TC-K03a: EXPLAIN câu SQL thật của lần xuất", () => {
  type Plan = { table: string | null; type: string | null };
  const explainLogged = async (q: { query: string; params: string }) => {
    const params = (JSON.parse(q.params) as unknown[]).map((p) =>
      typeof p === "string" && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(p)
        ? p.replace("T", " ").replace("Z", "")
        : p,
    );
    return prisma.$queryRawUnsafe<Plan[]>(`EXPLAIN ${q.query}`, ...params);
  };
  const onBookings = (q: string) =>
    /from\s+(`[^`]+`\.)?`?bookings`?\s/i.test(q.replace(/\s+/g, " ") + " ");

  // Bảng quá nhỏ thì MySQL chọn quét toàn bảng dù có index: thêm đơn nhiễu NGOÀI khoảng ngày (2027)
  // của một cụm khác để khoảng ngày xuất chỉ chiếm phần nhỏ của bảng (kế hoạch giống thật)
  beforeAll(async () => {
    const other = await createVenue({ name: `QA SQL nhiễu ${uid()}` });
    const court = await createCourt(other.id, w.sport.id, { name: "Sân nhiễu" });
    await insertBookings(
      Array.from({ length: 6_000 }, (_, k) =>
        bookingRow({
          userId: w.KA.user.id,
          courtId: court.id,
          date: `2027-${String(1 + (Math.floor(k / 448) % 12)).padStart(2, "0")}-${String(1 + (Math.floor(k / 16) % 28)).padStart(2, "0")}`,
          time: `${String(6 + (k % 16)).padStart(2, "0")}:00`,
          status: BookingStatus.CONFIRMED,
        }),
      ),
    );
    await prisma.$executeRawUnsafe("ANALYZE TABLE bookings");
  }, 60_000);

  it.each(["start_asc", "start_desc"])(
    "sort %s: câu đếm và câu lô không type=ALL trên bookings",
    async (sort) => {
      logged.length = 0;
      expect((await getExport(w.QL.cookie, { ...Q(), sort })).status).toBe(200);
      const mine = logged.filter(
        (q) => /^select/i.test(q.query.trim()) && onBookings(q.query) && /`start_at`/.test(q.query),
      );
      const count = mine.find((q) => /count\(/i.test(q.query));
      const batch = mine.find((q) => /order by/i.test(q.query) && /limit/i.test(q.query));
      expect(count, "không thấy câu đếm").toBeDefined();
      expect(batch, "không thấy câu lô").toBeDefined();
      for (const q of [count, batch]) {
        if (!q) continue;
        const plan = await explainLogged(q);
        for (const row of plan.filter((r) => r.table !== null && !r.table.startsWith("<"))) {
          expect(row.type, `${row.table}: ${q.query.slice(0, 80)}`).not.toBe("ALL");
        }
      }
    },
  );
});

// Bản viết tay (mô phỏng đủ biến thể mà một lần xuất không sinh ra: demo user_id IN, cả hai chiều)
describe("excel-export TC-K03: EXPLAIN câu lô và câu đếm không quét toàn bảng", () => {
  const explain = async (sql: string, ...params: unknown[]) =>
    prisma.$queryRawUnsafe<
      Array<{ type: string | null; table: string | null; key: string | null; Extra: string | null }>
    >(`EXPLAIN ${sql}`, ...params);
  const from = new Date("2026-11-30T17:00:00.000Z");
  const to = new Date("2026-12-31T17:00:00.000Z");

  it.each([
    ["không venueId", "", []],
    ["có venueId (court_id IN)", "AND b.court_id IN (1, 2, 3)", []],
    ["demo: user_id IN", "AND b.user_id IN (1, 2, 3)", []],
  ])("đếm và lô – %s", async (_name, extra) => {
    for (const order of ["ASC", "DESC"]) {
      const count = await explain(
        `SELECT COUNT(*) FROM bookings b WHERE b.start_at >= ? AND b.start_at < ? ${extra}`,
        from,
        to,
      );
      const batch = await explain(
        `SELECT b.id FROM bookings b WHERE b.start_at >= ? AND b.start_at < ? ${extra}
         AND (b.start_at > ? OR (b.start_at = ? AND b.id > ?)) ORDER BY b.start_at ${order}, b.id ${order} LIMIT 1000`,
        from,
        to,
        from,
        from,
        0,
      );
      for (const row of [...count, ...batch].filter((r) => r.table === "b")) {
        expect(row.type, `${_name} ${order}`).not.toBe("ALL");
      }
    }
  });
});

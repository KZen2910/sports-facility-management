import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString } from "../../utils/time";
import {
  type DashboardPath,
  type DashboardWorld,
  N0,
  bookingData,
  dashboardWorld,
  getDash,
  vn,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-097 (số câu SQL cố định), TC-098 (chỉ đọc, không khoá, không raw không an
// toàn), TC-099 (không chờ khoá đặt sân), TC-102 (migration), TC-103 (bất biến index khoá ngoại),
// cùng phần log query của TC-014, TC-025, TC-044, TC-065. Thay prisma dùng chung bằng client cùng
// adapter bật log "query" (như adminBookings.query.int.test.ts).
const { queries } = vi.hoisted(() => ({
  queries: [] as Array<{ query: string; params: string }>,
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

let w: DashboardWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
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

const debugSql = (...args: unknown[]) => {
  // eslint-disable-next-line no-console
  if (process.env["DEBUG_SQL"]) console.log(...args);
};
const norm = (q: string) => q.replace(/\s+/g, " ").trim();
const touches = (q: string, table: string) => new RegExp("`?\\b" + table + "\\b`?", "i").test(q);

// Gọi request, trả câu SQL của nó (bỏ câu đầu: requireAuth đọc users)
const capture = async (
  p: DashboardPath,
  query: Record<string, unknown> | string = {},
  cookie = cookieFor(w.QL.user),
) => {
  queries.length = 0;
  const res = await getDash(p, cookie, query);
  const all = queries.map((q) => norm(q.query));
  const [auth, ...rest] = all;
  return { res, auth: auth ?? "", rest };
};

// 1 đơn hoặc 1.000 đơn trên A1, A2, B1 rải tháng 11 (đủ trạng thái, có đơn hôm nay sau N0)
const fill = async (n: number) => {
  await wipeVenueBookings([w.A.id, w.B.id]);
  const courts = [w.A1.id, w.A2.id, w.B1.id];
  const statuses = ["CONFIRMED", "CHECKED_IN", "CANCELLED", "PENDING"] as const;
  const rows: Prisma.BookingCreateManyInput[] = [
    bookingData({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-26", "18:00"),
      createdAt: vn("2026-11-26", "08:00"),
    }),
  ];
  for (let k = 1; k < n; k++) {
    const date = addDaysToDateString("2026-11-01", k % 30);
    const hour = 6 + (Math.floor(k / 30) % 16);
    rows.push(
      bookingData({
        userId: w.KA.user.id,
        courtId: courts[k % 3]!,
        startAt: vn(date, `${String(hour).padStart(2, "0")}:00`),
        status: statuses[k % 4],
      }),
    );
  }
  await prisma.booking.createMany({ data: rows });
};

const CASES: Array<[DashboardPath, Record<string, unknown>, number]> = [];

describe("admin-dashboard TC-097: số câu SQL cố định (1 đơn = 1.000 đơn)", () => {
  it("RV, TD, OC (7 / 30), OT – có / không venueId", async () => {
    const shapes = (): Array<[DashboardPath, Record<string, unknown>]> => [
      ["revenue", {}],
      ["revenue", { venueId: w.A.id }],
      ["today", {}],
      ["today", { venueId: w.A.id }],
      ["occupancy", {}],
      ["occupancy", { venueId: w.A.id, range: "30" }],
      ["overdue-tasks", {}],
    ];
    await fill(1);
    const one: string[][] = [];
    for (const [p, q] of shapes()) one.push((await capture(p, q)).rest);
    await fill(1000);
    const many: string[][] = [];
    for (const [p, q] of shapes()) many.push((await capture(p, q)).rest);

    shapes().forEach(([p, q], i) => {
      const label = `${p} ${JSON.stringify(q)}`;
      debugSql(`[TC-097] ${label}: ${many[i]!.length} câu\n  ` + many[i]!.join("\n  "));
      expect(many[i]!.length, label).toBe(one[i]!.length);
      CASES.push([p, q, many[i]!.length]);
      // Không SELECT danh sách đơn để cộng trong code: mọi câu đọc bookings là tổng hợp, trừ
      // upcoming (LIMIT 5)
      for (const sql of many[i]!.filter((s) => /\bFROM\s+`?(?:\w+`?\.`?)?bookings\b/i.test(s))) {
        expect(/SUM\(|COUNT\(|LIMIT \?/i.test(sql), `${label}: ${sql.slice(0, 120)}`).toBe(true);
      }
    });
    const count = (p: DashboardPath, venue: boolean) =>
      CASES.find(([x, q]) => x === p && "venueId" in q === venue)?.[2];
    // Doanh thu: 1 câu tổng hợp (+ câu cụm: Prisma tách venue / courts)
    expect(count("revenue", false)).toBe(1);
    expect(count("revenue", true)).toBeLessThanOrEqual(3);
    // Hôm nay: câu 4 số + upcoming (Prisma đọc quan hệ court / venue / user bằng câu IN riêng)
    expect(count("today", false)).toBeLessThanOrEqual(5);
    expect(count("today", true)! - count("today", false)!).toBeLessThanOrEqual(2);
    // Lấp đầy: câu cụm (venues + courts) + câu tổng hợp (+ kiểm cụm khi có venueId)
    expect(count("occupancy", false)).toBeLessThanOrEqual(3);
    expect(count("occupancy", true)! - count("occupancy", false)!).toBe(1);
    expect(count("overdue-tasks", false)).toBe(1);
  });
});

describe("admin-dashboard TC-098: chỉ đọc, không khoá, không đổi giờ trên cột", () => {
  it("log query 4 API: không BEGIN / FOR UPDATE / ghi / CONVERT_TZ / DATE(", async () => {
    await fill(5);
    const all: string[] = [];
    for (const [p, q] of [
      ["revenue", { venueId: w.A.id }],
      ["revenue", {}],
      ["today", { venueId: w.A.id }],
      ["today", {}],
      ["occupancy", { venueId: w.A.id }],
      ["occupancy", { range: "30" }],
      ["overdue-tasks", {}],
    ] as Array<[DashboardPath, Record<string, unknown>]>) {
      const { res, rest } = await capture(p, q);
      expect(res.status).toBe(200);
      all.push(...rest);
    }
    const joined = all.join("\n");
    expect(joined).not.toMatch(/\bBEGIN\b|START TRANSACTION|\bCOMMIT\b|\bROLLBACK\b/i);
    expect(joined).not.toMatch(/FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i);
    expect(joined).not.toMatch(/^\s*(INSERT|UPDATE|DELETE)\b/im);
    expect(joined).not.toMatch(/CONVERT_TZ|\bDATE\(/i);
  });

  it("quét tĩnh mã nguồn module: không $queryRawUnsafe, $executeRawUnsafe, Prisma.raw(", () => {
    const dir = __dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const code = readFileSync(path.join(dir, f), "utf8")
        .split("\n")
        .map((l) => l.replace(/\/\/.*$/, ""))
        .join("\n");
      expect(code, f).not.toMatch(/\$queryRawUnsafe|\$executeRawUnsafe|Prisma\.raw\s*\(/);
    }
  });
});

describe("admin-dashboard TC-014, TC-044, TC-065, TC-025: phần log query", () => {
  it("TC-014: cụm E (không sân con) → không chạy câu tổng hợp doanh thu", async () => {
    const { res, rest } = await capture("revenue", { venueId: w.E.id });
    expect(res.status).toBe(200);
    expect(rest.some((q) => touches(q, "bookings"))).toBe(false);
  });

  it("TC-044: cụm X (ngừng) → occupancy không chạy câu tổng hợp", async () => {
    const { res, rest } = await capture("occupancy", { venueId: w.X.id });
    expect(res.body.data.hasActiveCourts).toBe(false);
    expect(rest.some((q) => touches(q, "bookings"))).toBe(false);
  });

  it("TC-065: venueId sai → 400, không câu nào sau requireAuth", async () => {
    for (const p of ["revenue", "today", "occupancy"] as const) {
      const { res, rest } = await capture(p, "venueId=abc");
      expect(res.status).toBe(400);
      expect(rest).toEqual([]);
    }
  });

  it("TC-025: câu upcoming không chọn phone / email của users", async () => {
    await fill(5);
    const { res, rest } = await capture("today", { venueId: w.A.id });
    expect(res.body.data.upcoming.length).toBeGreaterThan(0);
    const userReads = rest.filter((q) => /FROM `[^`]+`\.`users`|FROM `users`/i.test(q));
    expect(userReads.length).toBeGreaterThan(0);
    for (const q of userReads) {
      const columns = q.split(/\bFROM\b/i)[0] ?? "";
      expect(columns).not.toMatch(/`phone`|`email`|`password_hash`/);
    }
  });
});

describe("admin-dashboard TC-099: không chờ khoá của đặt sân", () => {
  it("transaction giữ courts A1 FOR UPDATE; RV, TD, OC ?venueId=A vẫn 200 ngay", async () => {
    vi.useRealTimers(); // transaction / timeout dùng giờ thật
    const cookie = cookieFor(w.QL.user);
    const elapsed = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM bookings WHERE court_id = ${w.A1.id} FOR UPDATE`;
        const started = Date.now();
        const results = await Promise.all(
          (["revenue", "today", "occupancy"] as const).map((p) =>
            getDash(p, cookie, { venueId: w.A.id }),
          ),
        );
        for (const r of results) expect(r.status).toBe(200);
        const waits = await prisma.$queryRaw<Array<{ n: bigint }>>`
          SELECT COUNT(*) AS n FROM information_schema.innodb_trx WHERE trx_state = 'LOCK WAIT'`;
        expect(Number(waits[0]?.n)).toBe(0);
        return Date.now() - started;
      },
      { timeout: 20_000 },
    );
    // Chờ khoá sẽ mất ≥ 5 giây (innodb_lock_wait_timeout) rồi 503
    expect(elapsed).toBeLessThan(4_000);
  });
});

describe("admin-dashboard TC-102, TC-103: migration admin_dashboard_indexes, bất biến index", () => {
  const indexes = async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string; col: string }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const map = new Map<string, string[]>();
    for (const r of rows) map.set(r.name, [...(map.get(r.name) ?? []), r.col]);
    return map;
  };

  it("TC-102: 2 index mới; SQL migration chỉ tạo 2 index", async () => {
    const idx = await indexes();
    expect(idx.get("bookings_created_at_idx")).toEqual(["created_at"]);
    expect(idx.get("bookings_cancelled_at_idx")).toEqual(["cancelled_at"]);

    const dir = path.resolve(__dirname, "../../../prisma/migrations");
    const folder = readdirSync(dir).find((f) => f.endsWith("_admin_dashboard_indexes"));
    expect(folder).toBeDefined();
    const sql = readFileSync(path.join(dir, folder!, "migration.sql"), "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(sql.match(/CREATE INDEX/g)).toHaveLength(2);
    expect(sql).not.toMatch(/ALTER TABLE|ADD COLUMN|DROP|FOREIGN KEY|REFERENCES|MODIFY/i);
  });

  it("TC-103: danh sách index bookings cố định; index khoá ngoại không chứa cột đổi khi huỷ", async () => {
    const idx = await indexes();
    expect(Object.fromEntries(idx)).toEqual({
      PRIMARY: ["id"],
      bookings_cancelled_at_idx: ["cancelled_at"],
      bookings_court_id_idx: ["court_id"],
      bookings_court_id_start_at_end_at_status_idx: ["court_id", "start_at", "end_at", "status"],
      bookings_created_at_idx: ["created_at"],
      bookings_recurring_id_fkey: ["recurring_id"],
      bookings_start_at_idx: ["start_at"],
      bookings_user_id_start_at_idx: ["user_id", "start_at"],
    });
    const fkCols = ["court_id", "user_id", "recurring_id"];
    const changing = [
      "status",
      "cancelled_at",
      "created_at",
      "cancelled_by",
      "cancelled_by_id",
      "cancel_reason",
      "checked_in_at",
      "checked_in_by_id",
    ];
    for (const [name, cols] of idx) {
      // 2 index mới: cột đầu không phải khoá ngoại
      if (name === "bookings_created_at_idx" || name === "bookings_cancelled_at_idx") {
        expect(fkCols).not.toContain(cols[0]);
      }
      // user_id / recurring_id: không index nào chứa cột đổi khi huỷ (ADR-0012)
      if (cols[0] === "user_id" || cols[0] === "recurring_id") {
        expect(
          cols.some((c) => changing.includes(c)),
          name,
        ).toBe(false);
      }
      // court_id: chỉ index tìm trùng (có từ trước) được chứa status; không thêm cột nào khác
      if (cols[0] === "court_id" && name !== "bookings_court_id_start_at_end_at_status_idx") {
        expect(
          cols.some((c) => changing.includes(c)),
          name,
        ).toBe(false);
      }
    }
  });
});

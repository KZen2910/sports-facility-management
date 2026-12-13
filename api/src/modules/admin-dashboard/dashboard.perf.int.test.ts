import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString, vietnamDayStartUtc } from "../../utils/time";
import {
  DAY,
  MINUTE,
  N0,
  type DashboardPath,
  bookingData,
  dashboardWorld,
  getDash,
  type DashboardWorld,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-095 (BR-13: 10.000 đơn, 1 lần khởi động + 5 lần đo, trung vị < 1.000 ms mỗi
// API) và TC-096 (EXPLAIN không `ALL` trên bookings) – Q-QA-06: đo trên MySQL 8.4 cài trực tiếp trên
// máy (không Docker). In số đo: DEBUG_PERF=1 npx vitest run src/modules/admin-dashboard/dashboard.perf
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

const log = (...args: unknown[]) => {
  if (process.env["DEBUG_PERF"]) console.log(...args);
};

const BOOKINGS = 10_000;
const TASKS = 500;
const LIMIT_MS = 1_000;

let w: DashboardWorld;
const venueIds: number[] = [];

// Hạt giống cố định (mulberry32)
const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  // 4 cụm × 5 sân = 20 sân
  const courts: number[] = [];
  for (const [name, open, close] of [
    ["P1", "06:00", "22:00"],
    ["P2", "06:30", "24:00"],
    ["P3", "05:00", "23:00"],
    ["P4", "00:00", "24:00"],
  ] as const) {
    const v = await w.venue(name, { openTime: open, closeTime: close });
    venueIds.push(v.id);
    for (let k = 1; k <= 5; k++) courts.push((await w.court(v.id, `Sân ${k}`)).id);
  }
  // 10.000 đơn rải 70 ngày quanh N0 (01/10 → 09/12), đủ trạng thái, created_at / cancelled_at rải đều
  const rnd = mulberry32(95);
  const statuses = [
    BookingStatus.CONFIRMED,
    BookingStatus.CONFIRMED,
    BookingStatus.CHECKED_IN,
    BookingStatus.CHECKED_IN,
    BookingStatus.PENDING,
    BookingStatus.CANCELLED,
  ];
  const first = addDaysToDateString("2026-11-26", -56);
  const rows: Prisma.BookingCreateManyInput[] = [];
  for (let k = 0; k < BOOKINGS; k++) {
    const date = addDaysToDateString(first, Math.floor(rnd() * 70));
    const startMin = (6 + Math.floor(rnd() * 32) * 0.5) * 60; // 06:00 … 21:30
    const startAt = new Date(vietnamDayStartUtc(date).getTime() + startMin * MINUTE);
    const status = statuses[Math.floor(rnd() * statuses.length)]!;
    rows.push(
      bookingData({
        userId: w.KA.user.id,
        courtId: courts[Math.floor(rnd() * courts.length)]!,
        startAt,
        minutes: rnd() < 0.5 ? 60 : 90,
        status,
        price: 100_000 + Math.floor(rnd() * 40) * 10_000,
        createdAt: new Date(startAt.getTime() - Math.floor(rnd() * 14 * DAY)),
        cancelledAt:
          status === BookingStatus.CANCELLED
            ? new Date(startAt.getTime() - Math.floor(rnd() * 3 * DAY))
            : null,
      }),
    );
  }
  for (let i = 0; i < rows.length; i += 2_000) {
    await prisma.booking.createMany({ data: rows.slice(i, i + 2_000) });
  }
  const taskRows: Prisma.TaskCreateManyInput[] = Array.from({ length: TASKS }, (_, k) => ({
    title: `Việc đo ${k}`,
    status: k % 4 === 0 ? TaskStatus.DONE : TaskStatus.NEW,
    completedAt: k % 4 === 0 ? N0 : null,
    createdById: w.QL.user.id,
    position: k * 1024,
    dueAt: new Date(N0.getTime() + ((k % 10) - 5) * DAY),
  }));
  await prisma.task.createMany({ data: taskRows });
  await prisma.$executeRawUnsafe("ANALYZE TABLE bookings");
  await prisma.$executeRawUnsafe("ANALYZE TABLE tasks");
}, 120_000);

afterAll(async () => {
  try {
    await prisma.task.deleteMany({ where: { createdById: w.QL.user.id } });
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
}, 60_000);

const CASES = (): Array<[string, DashboardPath, Record<string, unknown>]> => [
  ["RV", "revenue", {}],
  ["RV venueId", "revenue", { venueId: venueIds[0] }],
  ["TD", "today", {}],
  ["TD venueId", "today", { venueId: venueIds[1] }],
  ["OC 7", "occupancy", {}],
  ["OC 7 venueId", "occupancy", { venueId: venueIds[2] }],
  ["OC 30", "occupancy", { range: "30" }],
  ["OC 30 venueId", "occupancy", { venueId: venueIds[3], range: "30" }],
  ["OT", "overdue-tasks", {}],
];

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

describe("admin-dashboard TC-095: 10.000 đơn – trung vị 5 lần đo < 1.000 ms mỗi API", () => {
  it("1 lần khởi động + 5 lần đo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(N0);
    // performance.now() không bị giả (chỉ giả Date)
    const cookie = await cookieFor(w.QL.user);
    const version = await prisma.$queryRaw<Array<{ v: string }>>`SELECT VERSION() AS v`;
    const total = await prisma.booking.count();
    const lines: string[] = [];
    try {
      for (const [label, p, q] of CASES()) {
        expect((await getDash(p, cookie, q)).status).toBe(200); // khởi động
        const times: number[] = [];
        for (let k = 0; k < 5; k++) {
          const t0 = performance.now();
          const res = await getDash(p, cookie, q);
          times.push(performance.now() - t0);
          expect(res.status).toBe(200);
        }
        const m = median(times);
        lines.push(`| ${label} | ${times.map((t) => t.toFixed(0)).join(", ")} | ${m.toFixed(0)} |`);
        expect(m, label).toBeLessThan(LIMIT_MS);
      }
    } finally {
      vi.useRealTimers();
      log(
        `[TC-095] MySQL ${version[0]?.v}, bookings = ${total}\n| API | 5 lần (ms) | trung vị |\n` +
          lines.join("\n"),
      );
    }
  }, 120_000);
});

// ----- TC-096: EXPLAIN -----

type PlanRow = Record<string, unknown>;
const noBigInt = (_k: string, v: unknown) => (typeof v === "bigint" ? Number(v) : v);

const explain = async (sql: string, params: string): Promise<PlanRow[]> => {
  const values = (JSON.parse(params) as unknown[]).map((v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? v.replace("T", " ").replace("Z", "")
      : v,
  );
  return prisma.$queryRawUnsafe<PlanRow[]>(`EXPLAIN ${sql}`, ...values);
};

// Bảng bookings trong kế hoạch: tên bảng là `bookings` hoặc bí danh `b`
const bookingRows = (plan: PlanRow[]) =>
  plan.filter((r) => r["table"] === "bookings" || r["table"] === "b");

// Chạy EXPLAIN cho mọi câu đọc bookings của các API (trừ OT), trả kế hoạch theo nhãn
const plansOf = async () => {
  const cookie = await cookieFor(w.QL.user);
  const out: Array<{ label: string; sql: string; plan: PlanRow[] }> = [];
  for (const [label, p, q] of CASES()) {
    if (p === "overdue-tasks") continue;
    queries.length = 0;
    expect((await getDash(p, cookie, q)).status).toBe(200);
    const reads = queries
      .slice(1)
      .filter((x) => /\bbookings\b/i.test(x.query) && /^\s*(SELECT|WITH)\b/i.test(x.query));
    expect(reads.length, label).toBeGreaterThan(0);
    for (const r of reads)
      out.push({ label, sql: r.query, plan: await explain(r.query, r.params) });
  }
  return out;
};

const describePlans = (plans: Awaited<ReturnType<typeof plansOf>>) =>
  plans
    .map(
      ({ label, sql, plan }) =>
        `${label}: ${norm(sql).slice(0, 50)}… → ${JSON.stringify(
          plan.map((x) => [x["table"], x["type"], x["key"], x["rows"]]),
          noBigInt,
        )}`,
    )
    .join("\n");

describe("admin-dashboard TC-096: EXPLAIN trên bookings", () => {
  it("(a) dữ liệu TC-095: mọi câu dùng được index; ALL chỉ khi khoảng quét gần trọn bảng", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(N0);
    let plans: Awaited<ReturnType<typeof plansOf>> = [];
    try {
      plans = await plansOf();
      const table = await prisma.booking.count();
      for (const { label, plan } of plans) {
        for (const row of bookingRows(plan)) {
          const detail = `${label}: ${JSON.stringify(row, noBigInt)}`;
          // Điều kiện đi được index (không bọc cột trong hàm, không đổi múi giờ trên cột)
          expect(String(row["possible_keys"] ?? ""), detail).toMatch(/bookings_/);
          if (row["type"] === "ALL") {
            // 10.000 đơn chỉ rải 70 ngày: doanh thu mọi cụm quét 01/10 – 01/12 ≈ 87% bảng nên MySQL
            // chọn quét bảng (rẻ hơn tra index rồi đọc lại dòng). Chỉ chấp nhận ở câu đó.
            expect(label, detail).toBe("RV");
            expect(String(row["possible_keys"]), detail).toContain("bookings_start_at_idx");
            const scanned = await prisma.booking.count({
              where: {
                startAt: {
                  gte: vietnamDayStartUtc("2026-10-01"),
                  lt: vietnamDayStartUtc("2026-12-01"),
                },
              },
            });
            expect(scanned / table, detail).toBeGreaterThan(0.5);
          }
        }
        // courts / venues (bảng nhỏ) trong câu lấp đầy: tra theo khoá (eq_ref / ref) hoặc là bảng
        // dẫn đầu phép nối (MySQL có thể bắt đầu từ venues rồi đi index (court_id, …) của bookings)
        for (const row of plan.filter((x) => x["table"] === "c" || x["table"] === "v")) {
          expect(["eq_ref", "ref", "ALL"], `${label} ${String(row["table"])}`).toContain(
            row["type"],
          );
        }
      }
      const keysOf = (label: string) =>
        plans
          .filter((x) => x.label === label)
          .flatMap((x) => bookingRows(x.plan).map((r) => `${r["type"]}:${String(r["key"])}`));
      // "Mới đặt / Đã huỷ hôm nay" đi 2 index mới (TL-3)
      for (const label of ["TD", "TD venueId"]) {
        expect(keysOf(label)).toEqual(
          expect.arrayContaining([
            "range:bookings_created_at_idx",
            "range:bookings_cancelled_at_idx",
          ]),
        );
      }
      // Lọc cụm: doanh thu dùng index (court_id, start_at, …) – cả câu tổng hợp lẫn câu series theo ngày
      const idx = "range:bookings_court_id_start_at_end_at_status_idx";
      expect(keysOf("RV venueId")).toEqual([idx, idx]);
    } finally {
      vi.useRealTimers();
      log("[TC-096a] EXPLAIN (10.000 đơn / 70 ngày)\n" + describePlans(plans));
    }
  }, 60_000);
});

const norm = (q: string) => q.replace(/\s+/g, " ").trim();

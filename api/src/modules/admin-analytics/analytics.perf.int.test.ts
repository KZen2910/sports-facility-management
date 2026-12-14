import { appendFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString, vietnamDayStartUtc } from "../../utils/time";
import { createCustomer } from "../../../test/bookingFixtures";
import {
  DAY,
  MINUTE,
  bookingData,
  dashboardWorld,
  type DashboardWorld,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  type AnalyticsPath,
  getAnalytics,
  mkExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics TC-1213 (BR-18: 366 ngày, 10.000 đơn, trung vị 5 lần đo ≤ 1.500 ms mỗi API A1–A5; chỉ
// chạy khi RUN_PERF=1, QB-6) và TC-1214 (số câu SQL cố định, không phụ thuộc số đơn; luôn chạy).
// In số đo và EXPLAIN: RUN_PERF=1 npx vitest run src/modules/admin-analytics/analytics.perf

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

const RUN_PERF = process.env["RUN_PERF"] === "1";
// vitest không in stdout của test đạt: ghi số đo vào file nếu đặt PERF_OUT (và vẫn console.log)
const report = (text: string) => {
  console.log(text);
  const out = process.env["PERF_OUT"];
  if (out) appendFileSync(out, `${text}\n`);
};
const SMALL = 100;
const BIG = 10_000;
const LIMIT_MS = 1_500;
const FROM = "2025-12-15";
const TO = "2026-12-14"; // đúng 365 ngày (+ hôm nay) quanh NOW_A
const FIRST = "2025-12-15";

let w: DashboardWorld;
let cookie: string;
const courts: number[] = [];
let customers: number[] = [];
const venueIds: number[] = [];

const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rnd = mulberry32(1213);
const STATUSES = [
  BookingStatus.CONFIRMED,
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.CHECKED_IN,
  BookingStatus.PENDING,
  BookingStatus.CANCELLED,
];

const makeRows = (n: number): Prisma.BookingCreateManyInput[] =>
  Array.from({ length: n }, () => {
    const date = addDaysToDateString(FIRST, Math.floor(rnd() * 365));
    const startMin = (6 + Math.floor(rnd() * 32) * 0.5) * 60;
    const startAt = new Date(vietnamDayStartUtc(date).getTime() + startMin * MINUTE);
    const status = STATUSES[Math.floor(rnd() * STATUSES.length)]!;
    return bookingData({
      userId: customers[Math.floor(rnd() * customers.length)]!,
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
    });
  });
const insert = async (rows: Prisma.BookingCreateManyInput[]) => {
  for (let i = 0; i < rows.length; i += 2_000) {
    await prisma.booking.createMany({ data: rows.slice(i, i + 2_000) });
  }
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  cookie = await cookieFor(w.QL.user);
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
  customers = [w.KA.user.id];
  for (let i = 0; i < 49; i++) customers.push((await createCustomer()).user.id);
  const months = [
    "2025-12",
    ...Array.from({ length: 12 }, (_, m) => `2026-${String(m + 1).padStart(2, "0")}`),
  ];
  for (const venueId of venueIds) {
    for (const month of months) {
      await mkExpense({
        venueId,
        month,
        category: "RENT",
        amount: 12_000_000,
        userId: w.QL.user.id,
      });
      await mkExpense({
        venueId,
        month,
        category: "ELECTRICITY",
        amount: 3_000_007,
        userId: w.QL.user.id,
      });
    }
  }
  await insert(makeRows(SMALL));
}, 180_000);

afterAll(async () => {
  try {
    await wipeExpenses(venueIds);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
}, 120_000);

type Case = [string, AnalyticsPath, Record<string, unknown>];
const CASES = (): Case[] => {
  const base = { from: FROM, to: TO };
  return [
    ["A1", "summary", base],
    ["A1 venueId", "summary", { ...base, venueId: venueIds[0] }],
    ["A2 week", "timeseries", { ...base, group: "week" }],
    ["A2 month", "timeseries", { ...base, group: "month" }],
    ["A3", "breakdown", base],
    ["A4", "occupancy", base],
    ["A4 venueId", "occupancy", { ...base, venueId: venueIds[2] }],
    ["A5 week", "customers", { ...base, group: "week" }],
    ["A5 month", "customers", { ...base, group: "month" }],
  ];
};

// Câu SQL của nghiệp vụ (bỏ câu xác thực: users, sessions). Lưu ý Prisma tách `venue` + `include courts`
// thành 2 câu nên "kiểm cụm + lấy sân con" tính là 2.
const countFor = async (path: AnalyticsPath, q: Record<string, unknown>): Promise<number> => {
  queries.length = 0;
  const res = await getAnalytics(path, cookie, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return queries.filter((x) => !/`users`|\bsessions\b/.test(x.query)).length;
};

// Giới hạn của design 2.14 (không lọc): A1 ≤ 7, A2 ≤ 4, A3 = 3, A4 = 4, A5 = 2; lọc cụm thêm 1 câu kiểm
// cụm tồn tại
const BOUND: Record<AnalyticsPath, number> = {
  summary: 7,
  timeseries: 4,
  breakdown: 3,
  occupancy: 4,
  customers: 2,
  export: 0,
};

describe("TC-1214: số câu SQL mỗi request cố định, không phụ thuộc số đơn", () => {
  it("đúng giới hạn của design và bằng nhau giữa 100 và 10.000 đơn", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW_A);
    try {
      const small = new Map<string, number>();
      for (const [label, path, q] of CASES()) {
        const n = await countFor(path, q);
        small.set(label, n);
        if (process.env["DEBUG_PERF"] && n > BOUND[path])
          console.log(
            label,
            queries.map((x) => x.query.replace(/\s+/g, " ").slice(0, 90)),
          );
        expect(n, `${label}: ${n} câu`).toBeLessThanOrEqual(BOUND[path] + (q["venueId"] ? 1 : 0));
      }
      if (RUN_PERF) {
        await insert(makeRows(BIG - SMALL));
        await prisma.$executeRawUnsafe("ANALYZE TABLE bookings");
        for (const [label, path, q] of CASES()) {
          expect(await countFor(path, q), label).toBe(small.get(label));
        }
      }
    } finally {
      vi.useRealTimers();
    }
  }, 180_000);
});

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe.skipIf(!RUN_PERF)(
  "TC-1213: 10.000 đơn, kỳ 366 ngày – trung vị 5 lần đo ≤ 1.500 ms",
  () => {
    it("A1–A5", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(NOW_A);
      const lines: string[] = [];
      try {
        const total = await prisma.booking.count();
        const [{ v } = { v: "?" }] = await prisma.$queryRaw<
          Array<{ v: string }>
        >`SELECT VERSION() AS v`;
        for (const [label, path, q] of CASES()) {
          expect((await getAnalytics(path, cookie, q)).status).toBe(200); // khởi động
          const times: number[] = [];
          for (let k = 0; k < 5; k++) {
            const t0 = performance.now();
            const res = await getAnalytics(path, cookie, q);
            times.push(performance.now() - t0);
            expect(res.status).toBe(200);
          }
          const m = median(times);
          lines.push(
            `| ${label} | ${times.map((t) => t.toFixed(0)).join(", ")} | ${m.toFixed(0)} |`,
          );
          expect(m, label).toBeLessThanOrEqual(LIMIT_MS);
        }
        report(
          `[TC-1213] MySQL ${v}, bookings = ${total}\n| API | 5 lần (ms) | trung vị |\n${lines.join("\n")}`,
        );
      } finally {
        vi.useRealTimers();
      }
    }, 300_000);

    it("EXPLAIN các câu đọc bookings", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(NOW_A);
      const out: string[] = [];
      try {
        for (const [label, path, q] of CASES().filter(([l]) => !l.includes("venueId"))) {
          queries.length = 0;
          expect((await getAnalytics(path, cookie, q)).status).toBe(200);
          const reads = queries.filter(
            (x) => /\bbookings\b/i.test(x.query) && /^\s*(SELECT|WITH)\b/i.test(x.query),
          );
          for (const r of reads) {
            const values = (JSON.parse(r.params) as unknown[]).map((v) =>
              typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
                ? v.replace("T", " ").replace("Z", "")
                : v,
            );
            const plan = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
              `EXPLAIN ${r.query}`,
              ...values,
            );
            const rows = plan
              .filter((p) => p["table"] === "b" || p["table"] === "bookings")
              .map((p) => `${String(p["type"])}/${String(p["key"])}/${String(p["rows"])}`);
            out.push(
              `${label}: ${r.query.replace(/\s+/g, " ").slice(0, 60)}… → ${rows.join("; ")}`,
            );
          }
        }
        report(`[TC-1213 EXPLAIN]\n${out.join("\n")}`);
      } finally {
        vi.useRealTimers();
      }
    }, 120_000);
  },
);

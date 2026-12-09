import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  mkD123,
  moveBody,
  moveWorld,
  postMove,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd TC-083 (không FK tới users / courts) và TC-084 (thứ tự khoá: câu khoá sân đầu
// tiên, một câu, không JOIN, id tăng dần; khoá đơn sau; không đọc `bookings` thường trước khoá).
// Thay prisma dùng chung bằng client cùng adapter bật log "query".
const { queries } = vi.hoisted(() => ({ queries: [] as string[] }));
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
    queries.push(e.query.replace(/\s+/g, " ").trim());
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  await prisma.booking.deleteMany({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-083: booking_moves chỉ có khoá ngoại tới bookings", () => {
  it("không FK tới users / courts; có index (booking_id, id)", async () => {
    const fks = await prisma.$queryRaw<{ col: string; ref: string }[]>`
      SELECT COLUMN_NAME AS col, REFERENCED_TABLE_NAME AS ref
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking_moves'
        AND REFERENCED_TABLE_NAME IS NOT NULL`;
    expect(fks.map((f) => [f.col, f.ref])).toEqual([["booking_id", "bookings"]]);
    const idx = await prisma.$queryRaw<{ name: string; seq: number; col: string }[]>`
      SELECT INDEX_NAME AS name, SEQ_IN_INDEX AS seq, COLUMN_NAME AS col
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking_moves' AND INDEX_NAME <> 'PRIMARY'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const cols = idx.filter((i) => i.name === idx[0]?.name).map((i) => i.col);
    expect(cols).toEqual(["booking_id", "id"]);
  });
});

describe("TC-084: thứ tự khoá của dời đơn", () => {
  it("courts (một câu, id tăng dần) → venues / sports FOR SHARE → bookings FOR UPDATE; không đọc đơn trước khoá", async () => {
    const d = await mkD123(w);
    queries.length = 0;
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, { courtId: w.A2.id, date: "2026-12-10", time: "18:00" }),
    );
    expect(res.status).toBe(200);
    // Prisma không phát sự kiện cho BEGIN: câu khoá sân là câu đầu của transaction. Các câu trước nó
    // (đọc phiên, đọc chủ đơn để kiểm demo) nằm NGOÀI transaction.
    const start = queries.findIndex((q) => /FROM courts WHERE id IN/i.test(q));
    expect(start).toBeGreaterThanOrEqual(0);
    const inTx = queries.slice(start);
    const first = inTx[0] ?? "";
    // một câu khoá cả hai sân, không JOIN, ORDER BY id, FOR UPDATE
    expect(first).toMatch(/FROM courts WHERE id IN \(\?,\?\) ORDER BY id FOR UPDATE$/i);
    expect(first).not.toMatch(/\bJOIN\b/i);
    const ids = [Number(d.courtId), w.A2.id];
    expect(Math.min(...ids)).toBeLessThan(Math.max(...ids));
    const idxOf = (re: RegExp) => inTx.findIndex((q) => re.test(q));
    expect(inTx[0]).toBe(first);
    const venue = idxOf(/FROM venues WHERE id = \? FOR SHARE/i);
    const sport = idxOf(/FROM sports WHERE id = \? FOR SHARE/i);
    const booking = idxOf(/FROM bookings WHERE id = \? FOR UPDATE/i);
    expect(venue).toBeGreaterThan(0); // sau câu khoá sân
    expect(sport).toBeGreaterThan(venue);
    expect(booking).toBeGreaterThan(sport);
    // không câu đọc thường nào của bookings trước câu khoá đơn
    const plainBookingReads = inTx
      .slice(0, booking)
      .filter(
        (q) => /^select\b.*\bfrom\s+`?[\w.`]*bookings`?/i.test(q) && !/FOR (UPDATE|SHARE)/i.test(q),
      );
    expect(plainBookingReads).toEqual([]);
    // không khoá users
    expect(inTx.some((q) => /FROM users/i.test(q) && /FOR (UPDATE|SHARE)/i.test(q))).toBe(false);
  });
});

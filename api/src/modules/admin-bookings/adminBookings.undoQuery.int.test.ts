import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { getDetail } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { ensureTestDatabase } from "../../../test/db";
import { type MoveWorld, N0, mkD123, moveWorld } from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power TC-099: GET /api/admin/bookings/:id đọc lịch sử trạng thái bằng MỘT câu cố định, không
// phụ thuộc số sự kiện (không N+1). Thay prisma dùng chung bằng client cùng adapter bật log "query".
const { queries } = vi.hoisted(() => ({ queries: [] as string[] }));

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
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const statusEventReads = (qs: string[]) =>
  qs.filter((q) => /^select\b.*\bfrom\s+(?:`[^`]+`\.)?`booking_status_events`/i.test(q));

const detailQueries = async (id: number) => {
  queries.length = 0;
  const res = await getDetail(w.QL.cookie, id);
  expect(res.status).toBe(200);
  return { res, qs: [...queries] };
};

describe("TC-099: số câu SQL của chi tiết đơn không phụ thuộc số sự kiện", () => {
  it("1 và 20 sự kiện → cùng số câu, đúng 1 câu đọc booking_status_events", async () => {
    const d = await mkD123(w);
    const row = (i: number) => ({
      bookingId: d.id,
      kind: i % 2 === 0 ? ("CANCEL" as const) : ("UNCANCEL" as const),
      actorId: w.QL.user.id,
      actorRole: "ADMIN" as const,
      fromStatus: "CONFIRMED" as const,
      toStatus: "CANCELLED" as const,
      createdAt: new Date(N0.getTime() + i),
    });
    await prisma.bookingStatusEvent.create({ data: row(0) });
    const one = await detailQueries(d.id);
    await prisma.bookingStatusEvent.createMany({
      data: Array.from({ length: 19 }, (_, i) => row(i + 1)),
    });
    const many = await detailQueries(d.id);
    expect(one.res.body.data.statusEvents).toHaveLength(1);
    expect(many.res.body.data.statusEvents).toHaveLength(20);
    expect(many.qs.length).toBe(one.qs.length);
    expect(statusEventReads(one.qs)).toHaveLength(1);
    expect(statusEventReads(many.qs)).toHaveLength(1);
    // tên người làm gộp vào câu đọc users có sẵn: không thêm câu users nào theo số sự kiện
    const users = (qs: string[]) =>
      qs.filter((q) => /^select\b.*\bfrom\s+(?:`[^`]+`\.)?`users`/i.test(q));
    expect(users(many.qs).length).toBe(users(one.qs).length);
  });
});

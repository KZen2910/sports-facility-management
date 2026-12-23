import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { clusterA, createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW, cancelMine, mkRow, vn } from "../../../test/meFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// my-account TC-030 (design 2.3, BE-7, ADR-0009; ux-power 2.3): huỷ đơn là transaction ngắn chỉ khoá
// MỘT dòng bookings, không chạm courts / users / venues.
// Thay prisma dùng chung bằng client cùng adapter nhưng bật log "query" (như browse.query.int.test.ts).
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
    queries.push(e.query);
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

let A: Awaited<ReturnType<typeof clusterA>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  A = await clusterA();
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
// Tên bảng có thể kèm schema (`db`.`bookings`) hoặc không (`bookings`)
const table = (name: string) => "(?:`[^`]+`\\.)?`" + name + "`";
const selectsFrom = (q: string, name: string) =>
  new RegExp("^select\\b.*\\bfrom\\s+" + table(name), "i").test(q);
const updates = (q: string, name: string) =>
  new RegExp("^update\\s+" + table(name) + "\\s+set\\b", "i").test(q);

const callCancel = async (cookie: string, id: number) => {
  queries.length = 0;
  const res = await cancelMine(cookie, id);
  // Câu đầu là requireAuth (users theo id); phần còn lại là của lệnh huỷ
  const [auth, ...rest] = queries.map(norm);
  return { res, auth: auth ?? "", rest };
};

describe("TC-030: lệnh huỷ là transaction ngắn chỉ khoá một dòng đơn (ux-power 2.3)", () => {
  it("thành công: khoá 1 dòng bookings → đọc (id, user_id) → UPDATE có điều kiện → INSERT lịch sử → chỉ SELECT", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    const { res, auth, rest } = await callCancel(ka.cookie, row.id);
    expect(res.status).toBe(200);
    expect(auth).toMatch(/FROM sessions s JOIN users u ON/i); // requireAuth: 1 câu sessions JOIN users (ADR-0030)

    // Câu đầu của lệnh huỷ: khoá đúng MỘT dòng bookings theo khoá chính (Prisma không ghi BEGIN / COMMIT)
    expect(rest[0]).toMatch(/^select id from bookings where id = \? for update$/i);
    const insertAt = rest.findIndex((q) => /^insert into/i.test(q));
    expect(insertAt).toBeGreaterThan(0);
    const tx = rest.slice(0, insertAt + 1);
    expect(tx.filter((q) => /FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i.test(q))).toHaveLength(1);
    expect(tx.join("\n")).not.toMatch(/`courts`|`users`|`venues`|`sports`/i);

    const writes = tx.filter((q) => !/^select/i.test(q));
    expect(writes).toHaveLength(2);
    const update = writes[0]!;
    expect(updates(update, "bookings")).toBe(true);
    const where = update.split(/\bwhere\b/i)[1] ?? "";
    expect(where).toMatch(/`id` = \?/);
    expect(where).toMatch(/`user_id` = \?/);
    expect(where).toMatch(/`status` IN \(\?,\?\)/i);
    expect(where).toMatch(/`start_at` >= \?/);
    expect(update).not.toMatch(/`courts`|`venues`|`users`|is_active/i);
    expect(writes[1]).toMatch(/^insert into (?:`[^`]+`\.)?`booking_status_events`/i);

    // Đọc lại đơn sau transaction: chỉ SELECT (không khoá)
    for (const q of rest.slice(insertAt + 1)) expect(q).toMatch(/^(select|--)/i);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      BookingStatus.CANCELLED,
    );
  });

  it("lỗi 409: khoá → đọc → rollback, không UPDATE, không INSERT lịch sử", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
      status: BookingStatus.CANCELLED,
    });
    const { res, rest } = await callCancel(ka.cookie, row.id);
    expect(res.status).toBe(409);
    expect(rest[0]).toMatch(/^select id from bookings where id = \? for update$/i);
    expect(selectsFrom(rest[1]!, "bookings")).toBe(true);
    expect(rest.join("\n")).not.toMatch(/^(update|insert) /im);
    expect(rest.slice(0, 2).join("\n")).not.toMatch(/`courts`|`venues`/i);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { clusterA, createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW, cancelMine, mkRow, vn } from "../../../test/meFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// my-account TC-030 (design 2.3, BE-7, ADR-0009): huỷ đơn là MỘT câu UPDATE có điều kiện, không
// transaction, không FOR UPDATE, không chạm courts / users / venues trong câu ghi.
// Thay prisma dùng chung bằng client cùng adapter nhưng bật log "query" (như browse.query.int.test.ts).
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

describe("TC-030: lệnh huỷ sinh đúng một câu UPDATE có điều kiện", () => {
  it("thành công: đúng 1 UPDATE (id, user_id, status IN, start_at >=), sau đó chỉ SELECT; không khoá / transaction", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
    });
    const { res, auth, rest } = await callCancel(ka.cookie, row.id);
    expect(res.status).toBe(200);
    expect(selectsFrom(auth, "users")).toBe(true);

    const writes = rest.filter((q) => !/^select\b/i.test(q));
    expect(writes).toHaveLength(1);
    const update = writes[0]!;
    expect(rest[0]).toBe(update); // câu đầu tiên của lệnh huỷ là câu ghi
    expect(updates(update, "bookings")).toBe(true);
    const where = update.split(/\bwhere\b/i)[1] ?? "";
    expect(where).toMatch(/`id` = \?/);
    expect(where).toMatch(/`user_id` = \?/);
    expect(where).toMatch(/`status` IN \(\?,\?\)/i);
    expect(where).toMatch(/`start_at` >= \?/);
    expect(update).not.toMatch(/`courts`|`venues`|`users`|is_active/i);

    // Đọc lại đơn sau khi ghi: câu đầu đọc bookings theo (id, user_id); Prisma nạp sân / môn / cụm
    // bằng các câu SELECT riêng (không khoá)
    const reads = rest.slice(1);
    expect(selectsFrom(reads[0] ?? "", "bookings")).toBe(true);
    for (const q of reads) expect(q).toMatch(/^select\b/i);

    const all = queries.join("\n");
    expect(all).not.toMatch(/FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i);
    expect(all).not.toMatch(/\bBEGIN\b|START TRANSACTION|\bCOMMIT\b/i);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      BookingStatus.CANCELLED,
    );
  });

  it("lỗi 409: UPDATE (0 dòng) + 1 SELECT phân loại trên bookings", async () => {
    const ka = await createCustomer();
    const row = await mkRow({
      userId: ka.user.id,
      courtId: A.s1.id,
      startAt: vn("2026-11-15", "18:00"),
      status: BookingStatus.CANCELLED,
    });
    const { res, rest } = await callCancel(ka.cookie, row.id);
    expect(res.status).toBe(409);
    expect(rest).toHaveLength(2);
    expect(updates(rest[0]!, "bookings")).toBe(true);
    expect(selectsFrom(rest[1]!, "bookings")).toBe(true);
    expect(rest.join("\n")).not.toMatch(/FOR UPDATE|`courts`|`venues`/i);
  });
});

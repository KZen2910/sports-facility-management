import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { toDbDate } from "../../utils/time";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  N0,
  TODAY,
  type StaffWorld,
  getSchedule,
  getStaffVenues,
  mkD101,
  mkStaffBooking,
  postCheckIn,
  staffWorld,
  vn,
} from "../../../test/staffFixtures";
import { cleanupVenueData, createCourt, createVenue } from "../../../test/venueFixtures";

// staff-schedule TC-006 (số câu), TC-050 (migration), TC-051 (check-in một UPDATE theo khoá chính),
// TC-052 (lịch: số câu cố định, không N+1, index – xem ghi chú lệch design ở describe TC-052). Thay prisma dùng chung bằng client cùng adapter bật log
// "query" (như me.query.int.test.ts).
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

let w: StaffWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await staffWorld();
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

// Kết quả EXPLAIN / danh sách câu SQL chỉ in khi cần soi: DEBUG_SQL=1 npm test
const debugSql = (...args: unknown[]) => {
  if (process.env["DEBUG_SQL"]) console.log(...args);
};
const noBigInt = (_k: string, v: unknown) => (typeof v === "bigint" ? Number(v) : v);
const norm = (q: string) => q.replace(/\s+/g, " ").trim();
const table = (name: string) => "(?:`[^`]+`\\.)?`" + name + "`";
const selectsFrom = (q: string, name: string) =>
  new RegExp("^select\\b.*\\bfrom\\s+" + table(name), "i").test(q);
const updates = (q: string, name: string) =>
  new RegExp("^update\\s+" + table(name) + "\\s+set\\b", "i").test(q);

// Gọi request, trả câu SQL của nó (bỏ câu đầu: requireAuth đọc users)
const capture = async <T>(run: () => PromiseLike<T>) => {
  queries.length = 0;
  const res = await run();
  const all = queries.map((q) => ({ sql: norm(q.query), params: q.params }));
  const [auth, ...rest] = all;
  return { res, auth: auth?.sql ?? "", rest };
};

// Tham số Prisma log dạng JSON; ngày dạng chuỗi ISO / "yyyy-MM-dd HH:mm:ss" đều MySQL hiểu được
const explain = async (sql: string, params: string) => {
  const values = (JSON.parse(params) as unknown[]).map((v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? v.replace("T", " ").replace("Z", "")
      : v,
  );
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`EXPLAIN ${sql}`, ...values);
};

describe("TC-050: migration booking_checkin – 2 cột, không khoá ngoại, không index", () => {
  it("information_schema", async () => {
    const cols = await prisma.$queryRaw<Array<{ name: string; type: string; nullable: string }>>`
      SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        AND COLUMN_NAME IN ('checked_in_at', 'checked_in_by_id') ORDER BY COLUMN_NAME`;
    expect(cols).toEqual([
      { name: "checked_in_at", type: "datetime(3)", nullable: "YES" },
      { name: "checked_in_by_id", type: "int", nullable: "YES" },
    ]);
    const fks = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        AND COLUMN_NAME IN ('checked_in_at', 'checked_in_by_id')`;
    expect(Number(fks[0]?.n)).toBe(0);
    const idx = await prisma.$queryRaw<Array<{ name: string; col: string }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'`;
    expect(idx.some((r) => r.col === "checked_in_at" || r.col === "checked_in_by_id")).toBe(false);
    expect(
      idx.filter((r) => r.name === "bookings_court_id_start_at_end_at_status_idx"),
    ).toHaveLength(4);
    // Khoá ngoại của bookings không đổi (court, user, recurring)
    const refs = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT CONSTRAINT_NAME AS name FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' ORDER BY CONSTRAINT_NAME`;
    expect(refs.map((r) => r.name)).toEqual([
      "bookings_court_id_fkey",
      "bookings_recurring_id_fkey",
      "bookings_user_id_fkey",
    ]);
  });
});

describe("TC-006: danh sách cụm – một câu SQL", () => {
  it("ngoài câu users của requireAuth: đúng 1 SELECT venues, không khoá", async () => {
    const { res, auth, rest } = await capture(() => getStaffVenues(w.NV.cookie));
    expect(res.status).toBe(200);
    expect(auth).toMatch(/FROM sessions s JOIN users u ON/i); // requireAuth: 1 câu sessions JOIN users (ADR-0030)
    expect(rest).toHaveLength(1);
    expect(selectsFrom(rest[0]!.sql, "venues")).toBe(true);
    expect(rest[0]!.sql).not.toMatch(/FOR UPDATE|FOR SHARE/i);
  });
});

describe("TC-051: check-in là transaction ngắn chỉ khoá một dòng đơn, UPDATE theo khoá chính, không JOIN / subquery (ux-power 2.6)", () => {
  it("NV thành công: SELECT quyền (staff_venues, không khoá) → khoá 1 dòng bookings → UPDATE → INSERT lịch sử → đọc lại; EXPLAIN PRIMARY", async () => {
    const d = await mkD101(w);
    const { res, auth, rest } = await capture(() => postCheckIn(w.NV.cookie, d.id));
    expect(res.status).toBe(200);
    expect(auth).toMatch(/FROM sessions s JOIN users u ON/i); // requireAuth: 1 câu sessions JOIN users (ADR-0030)
    const sqls = rest.map((q) => q.sql);
    // (1) câu đọc quyền, không khoá
    expect(selectsFrom(sqls[0]!, "bookings")).toBe(true);
    expect(sqls[0]).toMatch(/`staff_venues`/);
    expect(sqls[0]).toMatch(/`user_id`/);
    expect(sqls[0]).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    // (2) transaction: khoá đúng MỘT dòng bookings theo khoá chính (Prisma không ghi BEGIN / COMMIT)
    expect(sqls[1]).toMatch(/^select id from bookings where id = \? for update$/i);
    const insertAt = sqls.findIndex((q) => /^insert into/i.test(q));
    expect(insertAt).toBeGreaterThan(1);
    const tx = sqls.slice(1, insertAt + 1);
    expect(tx.filter((q) => /FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i.test(q))).toHaveLength(1);
    expect(tx.join("\n")).not.toMatch(/`courts`|`users`|`venues`|`sports`|`staff_venues`/i);
    const writes = tx.filter((q) => !/^select/i.test(q));
    expect(writes).toHaveLength(2);
    const update = writes[0]!;
    expect(updates(update, "bookings")).toBe(true);
    const where = update.split(/\bwhere\b/i)[1] ?? "";
    expect(where).toMatch(/`id` = \?/);
    expect(where).toMatch(/`court_id` = \?/);
    expect(where).toMatch(/`status` = \?/);
    expect(where).toMatch(/`start_at` <= \?/);
    expect(where).toMatch(/`end_at` > \?/);
    expect(update).not.toMatch(/\bJOIN\b|\(\s*SELECT\b|`courts`|`staff_venues`|`venues`|`users`/i);
    expect(writes[1]).toMatch(/^insert into (?:`[^`]+`\.)?`booking_status_events`/i);
    // (3) sau transaction chỉ còn SELECT đọc lại
    for (const q of sqls.slice(insertAt + 1)) expect(q).toMatch(/^(select|--)/i);

    const updateAt = rest.findIndex((q) => q.sql === update);
    const plan = await explain(update, rest[updateAt]!.params);
    expect(plan).toHaveLength(1);
    expect(plan[0]?.["key"]).toBe("PRIMARY");
    expect(Number(plan[0]?.["rows"])).toBe(1);
    debugSql("[TC-051] EXPLAIN UPDATE:", JSON.stringify(plan[0], noBigInt));
  });

  it("lỗi: SELECT quyền → khoá → đọc phân loại → rollback (không UPDATE, không INSERT)", async () => {
    const d = await mkD101(w, { status: BookingStatus.CHECKED_IN });
    const { res, rest } = await capture(() => postCheckIn(w.NV.cookie, d.id));
    expect(res.status).toBe(409);
    const sqls = rest.map((q) => q.sql);
    expect(selectsFrom(sqls[0]!, "bookings")).toBe(true);
    expect(sqls[1]).toMatch(/^select id from bookings where id = \? for update$/i);
    // câu phân loại 0 dòng: UPDATE có điều kiện chạy rồi đọc status, start_at, end_at (cùng khoá)
    expect(updates(sqls[2]!, "bookings")).toBe(true);
    expect(selectsFrom(sqls[3]!, "bookings")).toBe(true);
    expect(sqls[3]).toMatch(/`status`/);
    expect(sqls[3]).toMatch(/`start_at`/);
    expect(sqls[3]).toMatch(/`end_at`/);
    expect(sqls[3]).not.toMatch(/`user_id`|`total_price`/);
    expect(sqls.join("\n")).not.toMatch(/^insert /im);
    expect(sqls.at(-1)).toMatch(/^-- Implicit .*ROLLBACK/);
  });

  it("QL: câu đọc quyền không nhắc staff_venues / courts", async () => {
    const d = await mkD101(w);
    const { res, rest } = await capture(() => postCheckIn(w.QL.cookie, d.id));
    expect(res.status).toBe(200);
    expect(selectsFrom(rest[0]!.sql, "bookings")).toBe(true);
    expect(rest[0]!.sql).not.toMatch(/`staff_venues`|`courts`/);
  });
});
// Lệch design 2.3 ("≤ 4 câu"): Prisma 7 (không bật relationJoins) nạp mỗi quan hệ lồng bằng một câu
// IN theo lô: venues, courts, sports, bookings, users (khách), recurring_bookings = 6 câu, + 1 câu tên
// người check-in. Số câu CỐ ĐỊNH, không phụ thuộc số sân / đơn (không N+1), mỗi bảng đọc đúng 1 lần.
describe("TC-052: lịch – số câu cố định, không N+1, range trên index (court_id, start_at, end_at, status)", () => {
  it("3 sân × 10 đơn bằng số câu 1 sân × 1 đơn (+ câu tên người check-in); cụm không có sân con: không đọc đơn", async () => {
    // Cụm lớn: 3 sân × 10 đơn, có CHECKED_IN của 2 người, buổi định kỳ của 2 chuỗi
    const big = await createVenue({ name: `${w.run} Lớn`, openTime: "00:00", closeTime: "24:00" });
    await prisma.staffVenue.create({ data: { userId: w.NV.user.id, venueId: big.id } });
    const ka2 = await createCustomer({ name: "Khách 2" });
    const series = [];
    for (let s = 0; s < 2; s++) {
      series.push(
        await prisma.recurringBooking.create({
          data: {
            userId: w.KA.user.id,
            courtId: w.A1.id,
            dayOfWeek: 4,
            startTime: "08:00",
            endTime: "09:00",
            startDate: toDbDate(TODAY),
            weeks: 4,
          },
        }),
      );
    }
    const bigCourtIds: number[] = [];
    for (let c = 0; c < 3; c++) {
      const court = await createCourt(big.id, w.pickleball.id, { name: `Sân ${c + 1}` });
      bigCourtIds.push(court.id);
      for (let i = 0; i < 10; i++) {
        await mkStaffBooking({
          userId: i % 2 === 0 ? w.KA.user.id : ka2.user.id,
          courtId: court.id,
          startAt: vn(TODAY, `${String(i * 2 + 1).padStart(2, "0")}:00`),
          minutes: 60,
          status: i < 2 ? BookingStatus.CHECKED_IN : BookingStatus.CONFIRMED,
          checkedInById: i === 0 ? w.NV.user.id : i === 1 ? w.NV2.user.id : null,
          recurringId: i === 5 ? series[c % 2]!.id : null,
        });
      }
    }
    // Cụm nhỏ: 1 sân × 1 đơn CONFIRMED
    const small = await createVenue({ name: `${w.run} Nhỏ` });
    await prisma.staffVenue.create({ data: { userId: w.NV.user.id, venueId: small.id } });
    const smallCourt = await createCourt(small.id, w.pickleball.id, { name: "Sân 1" });
    await mkStaffBooking({
      userId: w.KA.user.id,
      courtId: smallCourt.id,
      startAt: vn(TODAY, "18:00"),
    });

    const bigQ = await capture(() => getSchedule(w.NV.cookie, big.slug));
    const smallQ = await capture(() => getSchedule(w.NV.cookie, small.slug));
    const bare = await createVenue({ name: `${w.run} Không sân` });
    await prisma.staffVenue.create({ data: { userId: w.NV.user.id, venueId: bare.id } });
    const emptyQ = await capture(() => getSchedule(w.NV.cookie, bare.slug));
    expect(bigQ.res.status).toBe(200);
    expect(smallQ.res.status).toBe(200);
    expect(emptyQ.res.status).toBe(200);
    debugSql(
      "[TC-052] số câu (không tính requireAuth): 3×10 =",
      bigQ.rest.length,
      "; 1×1 =",
      smallQ.rest.length,
      "; cụm không sân =",
      emptyQ.rest.length,
      "\n" + bigQ.rest.map((q) => q.sql.slice(0, 140)).join("\n"),
    );
    // Không N+1: số câu không phụ thuộc số sân / đơn; chỉ thêm đúng 1 câu tên người check-in
    // TL-6 (admin-calendar-dnd): lịch có đơn định kỳ đọc thêm ĐÚNG 1 câu booking_moves ("Buổi k/n" theo
    // ngày gốc), không phụ thuộc số đơn → so số câu sau khi bỏ câu này
    const moves = (qs: { sql: string }[]) => qs.filter((q) => selectsFrom(q.sql, "booking_moves"));
    const core = (qs: { sql: string }[]) => qs.length - moves(qs).length;
    expect(moves(bigQ.rest).length).toBeLessThanOrEqual(1);
    expect(moves(smallQ.rest)).toHaveLength(0);
    expect(core(bigQ.rest)).toBe(smallQ.rest.length + 1);
    expect(smallQ.rest.length).toBe(6);
    // Mỗi bảng đúng một câu
    for (const t of ["venues", "courts", "sports", "bookings", "recurring_bookings"]) {
      expect(
        bigQ.rest.filter((q) => selectsFrom(q.sql, t)),
        t,
      ).toHaveLength(1);
    }
    // Không câu nào lặp theo đơn / sân
    expect(bigQ.rest.filter((q) => selectsFrom(q.sql, "bookings"))).toHaveLength(1);
    const userReads = bigQ.rest.filter((q) => selectsFrom(q.sql, "users"));
    expect(userReads).toHaveLength(2); // khách theo lô + tên người check-in
    // Cụm không có sân con: chỉ venues + courts (+ sports của Prisma), không đọc đơn
    expect(emptyQ.rest.map((q) => q.sql.split(" FROM ")[1]?.split(" ")[0])).not.toContain(
      "`bookings`",
    );
    expect(emptyQ.rest.some((q) => selectsFrom(q.sql, "bookings"))).toBe(false);

    const bookingQ = bigQ.rest.find((q) => selectsFrom(q.sql, "bookings"))!;
    expect(bookingQ.sql).toMatch(/`court_id` IN \(/i);
    expect(bookingQ.sql).not.toMatch(/\bJOIN\b.*`courts`|`venue_id`/i);
    expect(bookingQ.sql).not.toMatch(/`email`|`password_hash`/i);
    // Dữ liệu nền (ngày khác) để kế hoạch giống thật: bảng gần rỗng thì MySQL quét toàn bảng
    const noise = [];
    for (const courtId of bigCourtIds) {
      for (let d = 1; d <= 120; d++) {
        for (const h of [6, 9, 12, 15, 20]) {
          const start = new Date(Date.UTC(2026, 6, d, h - 7));
          noise.push({
            userId: w.KA.user.id,
            courtId,
            startAt: start,
            endAt: new Date(start.getTime() + 3_600_000),
            totalPrice: "100000",
            status: BookingStatus.CONFIRMED,
          });
        }
      }
    }
    await prisma.booking.createMany({ data: noise });
    await prisma.$executeRawUnsafe("ANALYZE TABLE bookings");
    const plan = await explain(bookingQ.sql, bookingQ.params);
    debugSql("[TC-052] EXPLAIN đơn hôm nay:", JSON.stringify(plan, noBigInt));
    expect(plan[0]?.["type"]).toBe("range");
    expect(plan[0]?.["key"]).toBe("bookings_court_id_start_at_end_at_status_idx");
    expect(bigQ.rest.map((q) => q.sql).join("\n")).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    // BR-04: không đọc email / mật khẩu khách từ DB (toStaffBookingItem chỉ map name, phone; câu
    // đọc cũng không được lấy cột thừa – phòng thủ chiều sâu, mutation (9))
    for (const q of [...bigQ.rest, ...smallQ.rest]) {
      expect(q.sql).not.toMatch(/`email`|`password_hash`/i);
    }
  });
});

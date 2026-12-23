import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  type AdminWorld,
  N0,
  REASON,
  T_SERIES,
  adminWorld,
  getCalendar,
  getDetail,
  getList,
  mkB,
  mkD123,
  mkR12,
  postCancel,
  postCancelSeries,
  vn,
} from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, createCourt, createVenue } from "../../../test/venueFixtures";

// admin-bookings TC-075 (migration), TC-076 (huỷ hộ một UPDATE theo PK), TC-077 (huỷ chuỗi theo PK),
// TC-078 (danh sách: số câu cố định, EXPLAIN), TC-079 (chi tiết, lịch). Thay prisma dùng chung bằng
// client cùng adapter bật log "query" (như staff.query.int.test.ts).
const { queries } = vi.hoisted(() => ({
  queries: [] as Array<{ query: string; params: string }>,
}));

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

let w: AdminWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await adminWorld();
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
// Phần danh sách cột (trước FROM đầu tiên) của câu SELECT
const columnsOf = (q: string) => q.split(/\bfrom\b/i)[0] ?? "";

// Gọi request, trả câu SQL của nó (bỏ câu đầu: requireAuth đọc users)
const capture = async <T>(run: () => PromiseLike<T>) => {
  queries.length = 0;
  const res = await run();
  const all = queries.map((q) => ({ sql: norm(q.query), params: q.params }));
  const [auth, ...rest] = all;
  return { res, auth: auth?.sql ?? "", rest };
};

const explain = async (sql: string, params: string) => {
  const values = (JSON.parse(params) as unknown[]).map((v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? v.replace("T", " ").replace("Z", "")
      : v,
  );
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`EXPLAIN ${sql}`, ...values);
};

// Dữ liệu nền (tháng 7–10/2026) để kế hoạch giống thật: bảng gần rỗng thì MySQL quét toàn bảng
let noiseDone = false;
const ensureNoise = async () => {
  if (noiseDone) return;
  const noise = [];
  for (const courtId of [w.A1.id, w.A2.id, w.B1.id, w.N1.id]) {
    for (let d = 0; d < 120; d++) {
      for (const h of [6, 9, 12, 15, 20]) {
        const start = new Date(Date.UTC(2026, 6, 1 + d, h - 7));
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
  noiseDone = true;
};

// ---------------------------------------------------------------------------------------------
describe("TC-075: migration admin_booking_cancel – 2 cột, không khoá ngoại, index start_at", () => {
  it("information_schema + SQL migration", async () => {
    const cols = await prisma.$queryRaw<Array<{ name: string; type: string; nullable: string }>>`
      SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        AND COLUMN_NAME IN ('cancel_reason', 'cancelled_by_id') ORDER BY COLUMN_NAME`;
    expect(cols).toEqual([
      { name: "cancel_reason", type: "varchar(300)", nullable: "YES" },
      { name: "cancelled_by_id", type: "int", nullable: "YES" },
    ]);
    const fks = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        AND COLUMN_NAME IN ('cancel_reason', 'cancelled_by_id')`;
    expect(Number(fks[0]?.n)).toBe(0);
    const refs = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT CONSTRAINT_NAME AS name FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' ORDER BY CONSTRAINT_NAME`;
    expect(refs.map((r) => r.name)).toEqual([
      "bookings_court_id_fkey",
      "bookings_recurring_id_fkey",
      "bookings_user_id_fkey",
    ]);
    const idx = await prisma.$queryRaw<Array<{ name: string; col: string; seq: number }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col, SEQ_IN_INDEX AS seq
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    expect(idx.filter((r) => r.name === "bookings_start_at_idx").map((r) => r.col)).toEqual([
      "start_at",
    ]);
    expect(idx.some((r) => r.col === "cancel_reason" || r.col === "cancelled_by_id")).toBe(false);
    // Index cũ còn nguyên
    const names = new Set(idx.map((r) => r.name));
    for (const n of [
      "PRIMARY",
      "bookings_court_id_idx",
      "bookings_court_id_start_at_end_at_status_idx",
      "bookings_user_id_start_at_idx",
    ]) {
      expect(names.has(n), n).toBe(true);
    }

    const dir = path.resolve(__dirname, "../../../prisma/migrations");
    const folder = readdirSync(dir).find((f) => f.endsWith("_admin_booking_cancel"));
    expect(folder).toBeDefined();
    const sql = readFileSync(path.join(dir, folder!, "migration.sql"), "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(sql.match(/ADD COLUMN/g)).toHaveLength(2);
    expect(sql.match(/CREATE INDEX/g)).toHaveLength(1);
    expect(sql).not.toMatch(/FOREIGN KEY|DROP|REFERENCES/i);
  });

  it("đơn cũ (tạo trước khi huỷ hộ) có 2 cột NULL", async () => {
    const d = await mkD123(w);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.cancelReason).toBeNull();
    expect(row.cancelledById).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-076: huỷ hộ là MỘT transaction ngắn chỉ khoá đúng dòng đơn (ux-power 2.3)", () => {
  it("thành công: khoá 1 dòng bookings → đọc → UPDATE theo PK → INSERT lịch sử; EXPLAIN PRIMARY rows 1", async () => {
    const d = await mkD123(w);
    const { res, auth, rest } = await capture(() =>
      postCancel(w.QL.cookie, d.id, { reason: REASON }),
    );
    expect(res.status).toBe(200);
    expect(auth).toMatch(/FROM sessions s JOIN users u ON/i); // requireAuth: 1 câu sessions JOIN users (ADR-0030)
    const sqls = rest.map((q) => q.sql);
    // Prisma không ghi BEGIN / COMMIT vào log query; transaction kết thúc ở câu INSERT lịch sử
    const insertAt = sqls.findIndex((q) => /^insert into/i.test(q));
    expect(insertAt).toBeGreaterThan(0);
    const tx = sqls.slice(0, insertAt + 1);
    // khoá đúng MỘT dòng bookings theo khoá chính, câu đầu tiên của transaction
    expect(tx[0]).toMatch(/^select id from bookings where id = \? for update$/i);
    expect(tx.filter((q) => /FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i.test(q))).toHaveLength(1);
    // đúng một UPDATE bookings (điều kiện cũ giữ nguyên) và một INSERT lịch sử
    const writes = tx.filter((q) => !/^select\b/i.test(q));
    expect(writes).toHaveLength(2);
    const update = writes[0]!;
    expect(updates(update, "bookings")).toBe(true);
    expect(writes[1]).toMatch(/^insert into (?:`[^`]+`\.)?`booking_status_events`/i);
    const where = update.split(/\bwhere\b/i)[1] ?? "";
    expect(where).toMatch(/`id` = \?/);
    expect(where).toMatch(/`status` IN \(\?,\s*\?\)/);
    expect(where).toMatch(/`start_at` > \?/);
    expect(where).not.toMatch(/`user_id`/);
    expect(update).not.toMatch(/\bJOIN\b|\(\s*SELECT\b|`courts`|`users`|`venues`/i);
    expect(update).toMatch(/`cancel_reason`/);
    expect(update).toMatch(/`cancelled_by_id`/);
    // không chạm courts / users / venues / sports trong transaction (thứ tự khoá không đảo)
    expect(tx.join("\n")).not.toMatch(/`courts`|`users`|`venues`|`sports`/i);
    // sau COMMIT chỉ đọc lại
    for (const q of sqls.slice(insertAt + 1)) expect(q).toMatch(/^(select|--)/i);
    debugSql("[TC-076] câu SQL:", "\n" + sqls.join("\n"));

    const updateAt = rest.findIndex((q) => q.sql === update);
    const plan = await explain(update, rest[updateAt]!.params);
    debugSql("[TC-076] EXPLAIN UPDATE:", JSON.stringify(plan, noBigInt));
    expect(plan).toHaveLength(1);
    expect(plan[0]?.["key"]).toBe("PRIMARY");
    expect(Number(plan[0]?.["rows"])).toBe(1);
  });

  it("lỗi 409: khoá → đọc → rollback, không UPDATE, không INSERT lịch sử", async () => {
    const d = await mkD123(w, { status: BookingStatus.CANCELLED });
    const { res, rest } = await capture(() => postCancel(w.QL.cookie, d.id, { reason: REASON }));
    expect(res.status).toBe(409);
    const sqls = rest.map((q) => q.sql);
    // Prisma ghi ROLLBACK ngầm của driver dạng chú thích "-- Implicit ROLLBACK"
    expect(sqls.at(-1)).toMatch(/^-- Implicit .*ROLLBACK/);
    const tx = sqls.slice(0, -1);
    expect(tx).toHaveLength(2);
    expect(tx[0]).toMatch(/for update$/i);
    expect(selectsFrom(tx[1]!, "bookings")).toBe(true);
    expect(columnsOf(tx[1]!)).toMatch(/`status`/);
    expect(columnsOf(tx[1]!)).toMatch(/`start_at`/);
    expect(columnsOf(tx[1]!)).not.toMatch(/`user_id`|`total_price`|`cancel_reason`/);
    expect(sqls.join("\n")).not.toMatch(/^update |^insert /im);
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-077: huỷ chuỗi theo khoá chính", () => {
  it("SELECT buổi (không khoá) + đúng 1 UPDATE … id IN (…) AND recurring_id AND status AND start_at; EXPLAIN PRIMARY", async () => {
    vi.setSystemTime(T_SERIES);
    const r12 = await mkR12(w);
    const { res, rest } = await capture(() =>
      postCancelSeries(w.QL.cookie, r12.series.id, { reason: REASON }),
    );
    expect(res.status).toBe(200);
    const sqls = rest.map((q) => q.sql);
    const writes = sqls.filter((q) => !/^select\b/i.test(q));
    expect(writes).toHaveLength(1);
    const update = writes[0]!;
    expect(sqls[sqls.length - 1]).toBe(update);
    expect(sqls.slice(0, -1).every((q) => /^select\b/i.test(q))).toBe(true);
    expect(selectsFrom(sqls[0]!, "recurring_bookings")).toBe(true);
    const where = update.split(/\bwhere\b/i)[1] ?? "";
    expect(where).toMatch(/`id` IN \(/);
    expect(where).toMatch(/`recurring_id` = \?/);
    expect(where).toMatch(/`status` IN \(/);
    expect(where).toMatch(/`start_at` > \?/);
    expect(where).not.toMatch(/`user_id`/);
    expect(sqls.join("\n")).not.toMatch(/FOR UPDATE|FOR SHARE|\bBEGIN\b/i);
    const updateParams = rest.find((q) => q.sql === update)!.params;
    const plan = await explain(update, updateParams);
    debugSql("[TC-077] EXPLAIN UPDATE:", JSON.stringify(plan, noBigInt));
    expect(plan[0]?.["key"]).toBe("PRIMARY");
    expect(plan[0]?.["type"]).toBe("range");
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-078: danh sách – số câu cố định, EXPLAIN", () => {
  it("1 đơn và 20 đơn (5 cụm, 5 khách, 3 chuỗi) cùng số câu ≤ 8; venueId thêm đúng 1 câu courts", async () => {
    // Tuần riêng 14–20/12/2026 để đếm chính xác
    const range = { from: "2026-12-14", to: "2026-12-20" };
    const one = await createVenue();
    const oneCourt = await createCourt(one.id, w.pickleball.id, { name: "Sân 1" });
    await mkB({ userId: w.KA.user.id, courtId: oneCourt.id, startAt: vn("2026-12-14", "08:00") });
    const single = await capture(() => getList(w.QL.cookie, { ...range, venueId: one.id }));
    expect(single.res.body.meta.total).toBe(1);

    const customers = [w.KA, w.KB, w.KP, w.KC, await createCustomer({ name: "Khách 5" })];
    const courts = [];
    for (let v = 0; v < 5; v++) {
      const venue = await createVenue();
      courts.push(await createCourt(venue.id, w.pickleball.id, { name: "Sân 1" }));
    }
    const series = [];
    for (let s = 0; s < 3; s++) {
      series.push(
        await prisma.recurringBooking.create({
          data: {
            userId: customers[s]!.user.id,
            courtId: courts[s]!.id,
            dayOfWeek: 2,
            startTime: "18:00",
            endTime: "19:30",
            startDate: new Date("2026-12-15T00:00:00.000Z"),
            weeks: 2,
          },
        }),
      );
    }
    for (let i = 0; i < 19; i++) {
      await mkB({
        userId: customers[i % 5]!.user.id,
        courtId: courts[i % 5]!.id,
        startAt: vn(
          `2026-12-${String(15 + (i % 6)).padStart(2, "0")}`,
          `${String(6 + Math.floor(i / 6) * 2).padStart(2, "0")}:00`,
        ),
        recurringId: i < 3 ? series[i]!.id : null,
      });
    }
    const many = await capture(() => getList(w.QL.cookie, range));
    expect(many.res.body.data).toHaveLength(20);
    const singleAll = await capture(() =>
      getList(w.QL.cookie, { ...range, id: many.res.body.data[0].id }),
    );
    expect(singleAll.res.body.meta.total).toBe(1);
    debugSql(
      "[TC-078] số câu: 20 đơn =",
      many.rest.length,
      "; 1 đơn =",
      singleAll.rest.length,
      "; 1 đơn + venueId =",
      single.rest.length,
      "\n" + many.rest.map((q) => q.sql.slice(0, 160)).join("\n"),
    );
    // TL-6 (admin-calendar-dnd): trang có đơn định kỳ đọc thêm ĐÚNG 1 câu booking_moves ("Buổi k/n"
    // theo ngày gốc), không phụ thuộc số đơn → so số câu sau khi bỏ câu này
    const moves = (qs: { sql: string }[]) => qs.filter((q) => selectsFrom(q.sql, "booking_moves"));
    const core = (qs: { sql: string }[]) => qs.length - moves(qs).length;
    expect(moves(many.rest)).toHaveLength(1);
    expect(moves(singleAll.rest).length).toBeLessThanOrEqual(1);
    expect(moves(single.rest).length).toBeLessThanOrEqual(1);
    expect(core(many.rest)).toBe(core(singleAll.rest));
    expect(many.rest.length).toBeLessThanOrEqual(8);
    expect(core(single.rest)).toBe(core(many.rest) + 1);
    expect(single.rest.filter((q) => selectsFrom(q.sql, "courts"))).toHaveLength(2);
    for (const q of [...many.rest, ...single.rest]) {
      expect(columnsOf(q.sql)).not.toMatch(/`email`|`password_hash`|`token_version`/i);
      expect(q.sql).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    }
    // Mỗi bảng đúng một câu đọc (không N+1)
    for (const t of ["courts", "sports", "venues", "users", "recurring_bookings"]) {
      expect(
        many.rest.filter((q) => selectsFrom(q.sql, t)),
        t,
      ).toHaveLength(1);
    }

    // q: users chỉ xuất hiện trong điều kiện (subquery), không thêm câu đọc riêng
    const withQ = await capture(() => getList(w.QL.cookie, { ...range, venueId: one.id, q: "An" }));
    expect(withQ.res.status).toBe(200);
    expect(withQ.rest.length).toBeLessThanOrEqual(single.rest.length);
  });

  it("EXPLAIN: mọi cụm → bookings_start_at_idx range, không filesort; theo cụm ≠ ALL; theo id const", async () => {
    await ensureNoise();
    const findOf = (rest: Array<{ sql: string; params: string }>) =>
      rest.find((q) => selectsFrom(q.sql, "bookings") && /ORDER BY/i.test(q.sql))!;

    const all = await capture(() => getList(w.QL.cookie, { from: "2026-11-23", to: "2026-11-29" }));
    const allPlan = await explain(findOf(all.rest).sql, findOf(all.rest).params);
    debugSql("[TC-078] EXPLAIN mọi cụm:", JSON.stringify(allPlan, noBigInt));
    expect(allPlan[0]?.["key"]).toBe("bookings_start_at_idx");
    expect(allPlan[0]?.["type"]).toBe("range");
    expect(String(allPlan[0]?.["Extra"] ?? "")).not.toMatch(/filesort/i);

    const desc = await capture(() =>
      getList(w.QL.cookie, { from: "2026-11-23", to: "2026-11-29", sort: "start_desc" }),
    );
    const descPlan = await explain(findOf(desc.rest).sql, findOf(desc.rest).params);
    debugSql("[TC-078] EXPLAIN mọi cụm giảm dần:", JSON.stringify(descPlan, noBigInt));
    expect(descPlan[0]?.["key"]).toBe("bookings_start_at_idx");
    expect(String(descPlan[0]?.["Extra"] ?? "")).not.toMatch(/filesort/i);

    const byVenue = await capture(() => getList(w.QL.cookie, { venueId: w.A.id }));
    const venuePlan = await explain(findOf(byVenue.rest).sql, findOf(byVenue.rest).params);
    debugSql("[TC-078] EXPLAIN theo cụm:", JSON.stringify(venuePlan, noBigInt));
    expect(venuePlan[0]?.["type"]).not.toBe("ALL");

    const d = await mkD123(w);
    const byId = await capture(() => getList(w.QL.cookie, { id: d.id }));
    const idPlan = await explain(findOf(byId.rest).sql, findOf(byId.rest).params);
    debugSql("[TC-078] EXPLAIN theo id:", JSON.stringify(idPlan, noBigInt));
    expect(idPlan[0]?.["type"]).toBe("const");

    const r12 = await mkR12(w);
    const byRec = await capture(() => getList(w.QL.cookie, { recurringId: r12.series.id }));
    const recPlan = await explain(findOf(byRec.rest).sql, findOf(byRec.rest).params);
    debugSql("[TC-078] EXPLAIN theo chuỗi:", JSON.stringify(recPlan, noBigInt));
    expect(recPlan[0]?.["type"]).not.toBe("ALL");
  });
});

// ---------------------------------------------------------------------------------------------
describe("TC-079: chi tiết và lịch – số câu cố định", () => {
  it("chi tiết đơn lẻ không người: không câu tên, không aggregate; buổi chuỗi có người: +1 users IN, +1 aggregate", async () => {
    const d = await mkD123(w);
    const plain = await capture(() => getDetail(w.QL.cookie, d.id));
    expect(plain.res.status).toBe(200);
    const usersPlain = plain.rest.filter((q) => selectsFrom(q.sql, "users")).length;

    vi.setSystemTime(T_SERIES);
    const r12 = await mkR12(w);
    await prisma.booking.update({
      where: { id: r12.ids[1]! },
      data: {
        status: BookingStatus.CANCELLED,
        checkedInAt: new Date("2026-11-17T10:52:00.000Z"),
        checkedInById: w.NV.user.id,
        cancelledAt: T_SERIES,
        cancelledBy: CancelActor.ADMIN,
        cancelledById: w.QL.user.id,
        cancelReason: REASON,
      },
    });
    const rich = await capture(() => getDetail(w.QL.cookie, r12.ids[1]!));
    expect(rich.res.status).toBe(200);
    debugSql(
      "[TC-079] chi tiết: đơn lẻ =",
      plain.rest.length,
      "; buổi chuỗi có người =",
      rich.rest.length,
      "\n" + rich.rest.map((q) => q.sql.slice(0, 160)).join("\n"),
    );
    expect(rich.rest.length).toBe(plain.rest.length + 2);
    const nameReads = rich.rest.filter((q) => selectsFrom(q.sql, "users") && /`id` IN/.test(q.sql));
    expect(rich.rest.filter((q) => selectsFrom(q.sql, "users")).length).toBe(usersPlain + 1);
    expect(nameReads.length).toBeGreaterThanOrEqual(1);
    expect(rich.rest.some((q) => /\bMIN\(|\bMAX\(|COUNT\(/i.test(q.sql))).toBe(true);
    expect(plain.rest.some((q) => /\bMIN\(|\bMAX\(/i.test(q.sql))).toBe(false);
  });

  it("lịch: 3 sân × 10 đơn = 1 sân × 1 đơn (+1 khi có CHECKED_IN), ≤ 7; cụm không sân không đọc đơn; EXPLAIN index sân", async () => {
    const big = await createVenue({ openTime: "00:00", closeTime: "24:00" });
    for (let c = 0; c < 3; c++) {
      const court = await createCourt(big.id, w.pickleball.id, { name: `Sân ${c + 1}` });
      for (let i = 0; i < 10; i++) {
        await mkB({
          userId: i % 2 ? w.KA.user.id : w.KB.user.id,
          courtId: court.id,
          startAt: vn(
            `2026-11-${String(23 + (i % 7)).padStart(2, "0")}`,
            `${String(1 + i * 2).padStart(2, "0")}:00`,
          ),
          minutes: 60,
          status: i === 0 ? BookingStatus.CHECKED_IN : BookingStatus.CONFIRMED,
          checkedInById: i === 0 ? w.NV.user.id : null,
        });
      }
    }
    const small = await createVenue();
    const sc = await createCourt(small.id, w.pickleball.id, { name: "Sân 1" });
    await mkB({ userId: w.KA.user.id, courtId: sc.id, startAt: vn("2026-11-25", "18:00") });
    const bigQ = await capture(() => getCalendar(w.QL.cookie, { venueId: big.id }));
    const smallQ = await capture(() => getCalendar(w.QL.cookie, { venueId: small.id }));
    const emptyQ = await capture(() => getCalendar(w.QL.cookie, { venueId: w.E.id }));
    debugSql(
      "[TC-079] lịch: 3×10 =",
      bigQ.rest.length,
      "; 1×1 =",
      smallQ.rest.length,
      "; cụm không sân =",
      emptyQ.rest.length,
    );
    expect(bigQ.rest.length).toBe(smallQ.rest.length + 1);
    expect(bigQ.rest.length).toBeLessThanOrEqual(8); // 7 + 1 câu booking_moves (admin-calendar-dnd 2.9)
    expect(emptyQ.rest.some((q) => selectsFrom(q.sql, "bookings"))).toBe(false);
    for (const q of bigQ.rest) {
      expect(columnsOf(q.sql)).not.toMatch(/`email`|`password_hash`/i);
      expect(q.sql).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    }

    await ensureNoise();
    const calA = await capture(() =>
      getCalendar(w.QL.cookie, { venueId: w.A.id, week: "2026-08-03" }),
    );
    const bookingQ = calA.rest.find((q) => selectsFrom(q.sql, "bookings"))!;
    const plan = await explain(bookingQ.sql, bookingQ.params);
    debugSql("[TC-079] EXPLAIN lịch:", JSON.stringify(plan, noBigInt));
    expect(plan[0]?.["key"]).toBe("bookings_court_id_start_at_end_at_status_idx");
    expect(plan[0]?.["type"]).toBe("range");
  });
});

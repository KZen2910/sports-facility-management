import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { resetNotificationsForTest, setTransportForTest } from "../notifications/dispatcher";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  CD,
  CL,
  CS,
  ME,
  N0,
  type PeopleWorld,
  SL,
  SP,
  SV,
  assign,
  deactivateBody,
  mkB,
  peopleWorld,
  person,
  vn,
} from "../../../test/peopleFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { cleanupVenueData, cookieFor, uid } from "../../../test/venueFixtures";

// people truy vấn (test-cases mục 16 + TC-025, TC-034, TC-074, TC-076): log câu SQL, EXPLAIN,
// migration, bất biến index TC-116. Thay prisma dùng chung bằng client bật log "query".
const { queries } = vi.hoisted(() => ({
  queries: [] as Array<{ query: string; params: string }>,
}));

// Thông báo trong web chạy nền và đọc/ghi DB; tắt để không lọt vào khoảng ghi log SQL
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

let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
  // File này chỉ soi câu SQL của request. Tắt email: hàng đợi email chạy nền sau khi huỷ đơn và đọc
  // `courts` để soạn thư; câu đó có lúc lọt vào khoảng ghi log (CI chậm) làm test chập chờn.
  setTransportForTest(null);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  resetNotificationsForTest();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// EXPLAIN chỉ in khi cần soi: DEBUG_SQL=1 npm test
const debugSql = (...args: unknown[]) => {
  if (process.env["DEBUG_SQL"]) console.log(...args);
};
const noBigInt = (_k: string, v: unknown) => (typeof v === "bigint" ? Number(v) : v);
const norm = (q: string) => q.replace(/\s+/g, " ").trim();
const TX = /^(BEGIN|COMMIT|ROLLBACK|START TRANSACTION|SET TRANSACTION)/i;

// Câu SQL của một request, bỏ câu đầu (requireAuth đọc users) và lệnh transaction
const capture = async <T>(run: () => PromiseLike<T>) => {
  queries.length = 0;
  const res = await run();
  const all = queries.map((q) => ({ sql: norm(q.query), params: q.params }));
  debugSql(`CAPTURE\n${all.map((q) => q.sql).join("\n")}`);
  const [auth, ...rest] = all;
  return { res, auth: auth?.sql ?? "", all, rest: rest.filter((q) => !TX.test(q.sql)) };
};

const explain = async (sql: string, params: string) => {
  const values = (JSON.parse(params) as unknown[]).map((v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? v.replace("T", " ").replace("Z", "")
      : v,
  );
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`EXPLAIN ${sql}`, ...values);
};

// Dữ liệu nền để kế hoạch giống thật (bảng gần rỗng thì MySQL quét toàn bảng)
let noiseDone = false;
const ensureNoise = async () => {
  if (noiseDone) return;
  const run = uid();
  const users = [];
  for (let i = 0; i < 40; i++) {
    users.push((await person(Role.CUSTOMER, `Noise ${run} ${i}`)).user.id);
  }
  const rows: Prisma.BookingCreateManyInput[] = [];
  for (const [i, userId] of users.entries()) {
    for (let d = 0; d < 30; d++) {
      const start = new Date(Date.UTC(2026, 7, 1 + d, (i % 12) + 1));
      rows.push({
        userId,
        courtId: [w.A1.id, w.A2.id, w.B1.id][i % 3]!,
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        totalPrice: "100000",
        status: BookingStatus.CONFIRMED,
      });
    }
  }
  await prisma.booking.createMany({ data: rows });
  await prisma.$executeRawUnsafe("ANALYZE TABLE users, bookings");
  noiseDone = true;
};

describe("people TC-115, TC-116: migration và bất biến index", () => {
  type IndexRow = { indexName: string; columnName: string; seq: number | bigint };
  const indexes = async (table: string) => {
    const rows = await prisma.$queryRawUnsafe<IndexRow[]>(
      `SELECT INDEX_NAME AS indexName, COLUMN_NAME AS columnName, SEQ_IN_INDEX AS seq
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
      table,
    );
    const map = new Map<string, string[]>();
    for (const r of rows) map.set(r.indexName, [...(map.get(r.indexName) ?? []), r.columnName]);
    return map;
  };

  it("people TC-115: users.is_active NOT NULL DEFAULT 1, 2 index mới, SQL migration đúng 1 cột + 2 index", async () => {
    const col = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT COLUMN_TYPE AS t, IS_NULLABLE AS n, COLUMN_DEFAULT AS d FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_active'`;
    expect(col[0]).toEqual({ t: "tinyint(1)", n: "NO", d: "1" });
    const u = await indexes("users");
    expect(u.get("users_role_created_at_idx")).toEqual(["role", "created_at"]);
    expect(u.get("users_role_name_idx")).toEqual(["role", "name"]);
    const b = await indexes("bookings");
    // + bookings_created_at_idx, bookings_cancelled_at_idx: migration admin_dashboard_indexes (bước
    // 13, admin-dashboard design 3) – cột đầu không phải khoá ngoại, bất biến ADR-0012 kiểm ở TC-116
    // và admin-dashboard TC-103. Migration people vẫn không chạm bookings (kiểm SQL bên dưới).
    expect([...b.keys()].sort()).toEqual([
      "PRIMARY",
      "bookings_cancelled_at_idx",
      "bookings_court_id_idx",
      "bookings_court_id_start_at_end_at_status_idx",
      "bookings_created_at_idx",
      "bookings_recurring_id_fkey",
      "bookings_start_at_idx",
      "bookings_user_id_start_at_idx",
    ]);
    const dir = path.resolve(__dirname, "../../../prisma/migrations");
    const name = readdirSync(dir).find((d) => d.endsWith("_people_account_status"));
    expect(name).toBeDefined();
    const sql = readFileSync(path.join(dir, name!, "migration.sql"), "utf8")
      .split("\n")
      .filter((l) => !l.startsWith("--") && l.trim() !== "")
      .join("\n");
    expect(sql.match(/ADD COLUMN/g)).toHaveLength(1);
    expect(sql.match(/CREATE INDEX/g)).toHaveLength(2);
    expect(sql).not.toMatch(/bookings/);
  });

  it("people TC-116: không index nào có cột đầu là khoá ngoại của bookings chứa status / cột huỷ, check-in", async () => {
    const fks = await prisma.$queryRaw<Array<{ col: string }>>`
      SELECT COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND REFERENCED_TABLE_NAME IS NOT NULL`;
    const fkCols = new Set(fks.map((f) => f.col));
    expect([...fkCols].sort()).toEqual(["court_id", "recurring_id", "user_id"]);
    const forbidden = [
      "status",
      "checked_in_at",
      "checked_in_by_id",
      "cancelled_at",
      "cancelled_by",
      "cancelled_by_id",
      "cancel_reason",
    ];
    const b = await indexes("bookings");
    // Mỗi khoá ngoại phải có ÍT NHẤT một index bắt đầu bằng nó mà KHÔNG chứa cột đổi khi huỷ / check-in
    // (InnoDB dùng index đó cho khoá ngoại). Index tìm trùng (court_id, start_at, end_at, status) tồn
    // tại SONG SONG với index riêng bookings_court_id_idx (TB-2) nên vẫn đúng bất biến.
    for (const fk of fkCols) {
      const starting = [...b.entries()].filter(([, cols]) => cols[0] === fk);
      expect(starting.length, fk).toBeGreaterThan(0);
      const clean = starting.filter(([, cols]) => !cols.some((c) => forbidden.includes(c)));
      expect(clean.length, `${fk} cần index khoá ngoại không chứa status`).toBeGreaterThan(0);
    }
    // user_id: MỌI index bắt đầu bằng user_id không được chứa status (ADR-0012)
    for (const [name, cols] of b) {
      if (cols[0] === "user_id" || cols[0] === "recurring_id") {
        expect(
          cols.some((c) => forbidden.includes(c)),
          name,
        ).toBe(false);
      }
    }
  });
});

describe("people TC-074, TC-076: requireAuth 1 câu; câu khoá khách dùng chung", () => {
  it("people TC-074: ME → đúng 1 câu users lấy role, token_version, is_active", async () => {
    const { all } = await capture(() => ME(w.KA.cookie));
    // ADR-0030: requireAuth = 1 câu sessions JOIN users, getMe = 1 câu users
    const auth = all.filter((q) => /FROM\s+sessions s JOIN users u/i.test(q.sql));
    expect(auth).toHaveLength(1);
    expect(auth[0]?.sql).toMatch(/u\.role.*u\.is_active.*u\.token_version/i);
    expect(all.filter((q) => /FROM `users`/i.test(q.sql))).toHaveLength(1);
  });

  it("people TC-076: B và RB – câu khoá khách SELECT id, is_active … FOR UPDATE ngay sau khoá sân", async () => {
    const ka = await person(Role.CUSTOMER, "KA76");
    for (const send of [
      async () =>
        postBookingBody(await cookieFor(ka.user), bookingBody(w.A1.id, "2026-11-27", "20:00")),
      async () =>
        postRecurring(await cookieFor(ka.user), seriesBody(w.B1.id, "2026-11-27", "20:00", 60, 2)),
    ]) {
      const { res, all } = await capture(send);
      expect(res.status).toBe(201);
      const qs = all.map((q) => q.sql);
      const lock = qs.findIndex((q) =>
        /FROM courts c .* FOR UPDATE OF c FOR SHARE OF v, s$/i.test(q),
      );
      expect(lock).toBeGreaterThan(0);
      expect(qs[lock + 1]).toMatch(
        /^SELECT id, is_active AS isActive FROM users WHERE id = \? FOR UPDATE$/i,
      );
    }
  });
});

describe("people TC-025, TC-034: câu ghi của gán cụm, đặt lại mật khẩu", () => {
  it("people TC-025: SV chỉ chạm venues (FOR SHARE), users (FOR UPDATE), staff_venues; không bookings, không UPDATE users", async () => {
    const nv = await person(Role.STAFF, "NV25");
    await assign(nv.user.id, [w.A.id]);
    const { res, rest } = await capture(() => SV(w.QL.cookie, nv.user.id, { venueIds: [w.B.id] }));
    expect(res.status).toBe(200);
    const sqls = rest.map((q) => q.sql);
    debugSql("SV", sqls);
    expect(sqls[0]).toMatch(
      /^SELECT id, is_active AS isActive FROM venues WHERE id IN \(\?\) ORDER BY id FOR SHARE$/,
    );
    expect(sqls[1]).toMatch(/^SELECT id FROM users WHERE id = \? AND role = 'STAFF' FOR UPDATE$/);
    expect(
      sqls.some((q) =>
        /^DELETE FROM `staff_venues` WHERE .*`user_id` = \?.*`venue_id` IN/i.test(q),
      ),
    ).toBe(true);
    expect(sqls.some((q) => /^INSERT INTO `staff_venues`/i.test(q))).toBe(true);
    expect(sqls.some((q) => /bookings/i.test(q))).toBe(false);
    expect(sqls.some((q) => /^UPDATE `users`/i.test(q))).toBe(false);
    // (TC-022 f) gửi lại đúng danh sách hiện tại → không INSERT / DELETE thừa
    const again = await capture(() => SV(w.QL.cookie, nv.user.id, { venueIds: [w.B.id] }));
    expect(again.rest.some((q) => /^(INSERT|DELETE)/i.test(q.sql))).toBe(false);
  });

  it("people TC-034: SP – đúng 1 UPDATE users ghi password_hash + token_version + 1 có role = STAFF, không transaction", async () => {
    const nv = await person(Role.STAFF, "NV34");
    const { res, all } = await capture(() => SP(w.QL.cookie, nv.user.id));
    expect(res.status).toBe(200);
    const updates = all.filter((q) => /^UPDATE `users`/i.test(q.sql));
    expect(updates).toHaveLength(1);
    expect(updates[0]!.sql).toMatch(
      /`password_hash` = \?.*`token_version` = \(`users`\.`token_version` \+ \?\)/,
    );
    expect(updates[0]!.sql).toMatch(/`role` = CAST\(\? AS CHAR\)|`role` = \?/);
    expect(all.some((q) => TX.test(q.sql))).toBe(false);
  });
});

describe("people TC-117: ngừng kèm huỷ – đúng 3 câu theo thứ tự, không courts, EXPLAIN UPDATE theo PRIMARY", () => {
  it("thành công / 0 đơn / 409", async () => {
    const kb = await person(Role.CUSTOMER, "KB117");
    await mkB({ userId: kb.user.id, courtId: w.A1.id, startAt: vn("2026-11-29", "06:00") });
    await mkB({ userId: kb.user.id, courtId: w.B1.id, startAt: vn("2026-11-30", "06:00") });
    const { res, all } = await capture(() => CS(w.QL.cookie, kb.user.id, deactivateBody()));
    expect(res.status).toBe(200);
    const sqls = all.map((q) => q.sql);
    debugSql("CS", sqls);
    // Adapter MariaDB không ghi BEGIN / COMMIT vào log query: 3 câu đầu sau requireAuth là phần
    // transaction (các câu sau là đọc lại CustomerItem ngoài transaction)
    const inTx = sqls.slice(1, 5);
    expect(inTx).toHaveLength(4);
    expect(inTx[0]).toMatch(
      /^UPDATE `users` SET `is_active` = \?, `token_version` = .* WHERE .*`id` = \?.*`role` = .*`is_active` = \?/,
    );
    // ADR-0030: ngừng tăng token_version nên thu hồi dòng sessions trong cùng transaction
    expect(inTx[1]).toMatch(
      /^UPDATE sessions SET revoked_at = UTC_TIMESTAMP\(3\).*WHERE user_id = \? AND revoked_at IS NULL/i,
    );
    expect(inTx[2]).toMatch(
      /^SELECT `bookings`\.`id` FROM `bookings` WHERE .*`user_id` = \?.*`status` IN .*`start_at` > \?/,
    );
    expect(inTx[2]).not.toMatch(/FOR UPDATE|FOR SHARE/i);
    expect(inTx[3]).toMatch(
      /^UPDATE `bookings` SET .* WHERE .*`id` IN \(\?,\?\).*`user_id` = \?.*`status` IN .*`start_at` > \?/,
    );
    expect(sqls.some((q) => /courts/i.test(q))).toBe(false);

    const upd = all.find((q) => q.sql === inTx[3]);
    const plan = await explain(upd!.sql, upd!.params);
    debugSql("EXPLAIN UPDATE bookings", JSON.stringify(plan, noBigInt));
    expect(plan[0]).toMatchObject({ key: "PRIMARY", type: "range" });

    // 0 đơn sắp tới → không có câu UPDATE bookings
    const ke = await person(Role.CUSTOMER, "KE117");
    const zero = await capture(() => CS(w.QL.cookie, ke.user.id, deactivateBody()));
    expect(zero.res.body.data.cancelledCount).toBe(0);
    expect(zero.all.some((q) => /^UPDATE `bookings`/i.test(q.sql))).toBe(false);

    // 409: câu ghi users khớp 0 dòng → rollback (không câu bookings) → đúng 1 câu SELECT role, is_active
    const conflict = await capture(() => CS(w.QL.cookie, kb.user.id, deactivateBody()));
    expect(conflict.res.status).toBe(409);
    expect(conflict.rest.map((q) => q.sql)).toHaveLength(3);
    expect(conflict.rest[0]!.sql).toMatch(/^UPDATE `users`/);
    expect(conflict.rest[1]!.sql).toMatch(/ROLLBACK/);
    expect(conflict.rest[2]!.sql).toMatch(
      /^SELECT `users`\.`id`, `users`\.`role`, `users`\.`is_active` FROM `users`/,
    );
  });
});

describe("people TC-118, TC-119: số câu cố định, EXPLAIN danh sách khách", () => {
  it("people TC-118: CL 3 câu với mọi số dòng / mọi sort; EXPLAIN đúng index; không đọc password_hash", async () => {
    await ensureNoise();
    const counts: number[] = [];
    for (const sort of ["created_desc", "name_asc", "upcoming_desc"] as const) {
      for (const q of [undefined, "Noise"]) {
        const { res, rest } = await capture(() => CL(w.QL.cookie, { sort, ...(q ? { q } : {}) }));
        expect(res.status).toBe(200);
        counts.push(rest.length);
        for (const r of rest) expect(r.sql).not.toMatch(/password_hash/);
      }
    }
    expect(new Set(counts)).toEqual(new Set([3]));
    const one = await capture(() => CL(w.QL.cookie, { q: "Khách Ngừng" }));
    expect(one.rest).toHaveLength(3);

    const plans: Record<string, Array<Record<string, unknown>>> = {};
    for (const sort of ["created_desc", "name_asc", "upcoming_desc"] as const) {
      const { rest } = await capture(() => CL(w.QL.cookie, { sort }));
      const [count, page, stats] = [
        rest.find((r) => /^SELECT COUNT\(\*\) AS n FROM users u/.test(r.sql))!,
        rest.find((r) => /^SELECT u\.id, u\.name/.test(r.sql))!,
        rest.find((r) => /FROM bookings WHERE user_id IN/.test(r.sql))!,
      ];
      plans[`count`] = await explain(count.sql, count.params);
      plans[sort] = await explain(page.sql, page.params);
      plans[`stats`] = await explain(stats.sql, stats.params);
    }
    debugSql("EXPLAIN CL", JSON.stringify(plans, noBigInt, 2));
    expect(plans["count"]![0]).toMatchObject({ table: "u", type: "ref" });
    expect(String(plans["count"]![0]!["key"])).toMatch(/users_role_(created_at|name)_idx/);
    expect(plans["created_desc"]![0]).toMatchObject({ key: "users_role_created_at_idx" });
    expect(String(plans["created_desc"]![0]!["Extra"] ?? "")).not.toMatch(/filesort/);
    expect(plans["name_asc"]![0]).toMatchObject({ key: "users_role_name_idx" });
    expect(String(plans["name_asc"]![0]!["Extra"] ?? "")).not.toMatch(/filesort/);
    const derived = plans["upcoming_desc"]!.find((r) => r["table"] === "bookings");
    expect(derived).toMatchObject({ type: "range", key: "bookings_start_at_idx" });
    // Trang 20 khách "nhiễu" chiếm ~nửa bảng bookings của DB test → MySQL chọn quét CẢ index
    // (user_id, start_at) thay vì range – vẫn đúng index, không quét bảng. Trang ít khách (tỉ lệ thật
    // của bản demo) → range (ghi ở design mục 10).
    expect(plans["stats"]![0]).toMatchObject({ key: "bookings_user_id_start_at_idx" });
    expect(["range", "index"]).toContain(plans["stats"]![0]!["type"]);
    const small = await capture(() => CL(w.QL.cookie, { q: "Nguyễn An" }));
    const smallStats = small.rest.find((r) => /FROM bookings WHERE user_id IN/.test(r.sql))!;
    const smallPlan = await explain(smallStats.sql, smallStats.params);
    debugSql("EXPLAIN stats (ít khách)", JSON.stringify(smallPlan, noBigInt));
    expect(smallPlan[0]).toMatchObject({ key: "bookings_user_id_start_at_idx" });
    expect(["range", "ref"]).toContain(smallPlan[0]!["type"]);
  });

  it("people TC-119: SL và CD – số câu không phụ thuộc số dòng", async () => {
    const run = uid();
    const one = await person(Role.STAFF, `SL119 ${run} single`);
    const few = await capture(() => SL(w.QL.cookie, { q: one.user.name }));
    for (let i = 0; i < 20; i++) {
      const p = await person(Role.STAFF, `SL119 ${run} many ${i}`);
      await assign(p.user.id, [w.A.id, w.B.id, w.X.id]);
    }
    const many = await capture(() => SL(w.QL.cookie, { q: `${run} many` }));
    expect(many.res.body.data).toHaveLength(20);
    expect(many.rest.length).toBe(few.rest.length);
    expect(many.rest.length).toBeLessThanOrEqual(4);

    const k0 = await person(Role.CUSTOMER, "CD119 zero");
    const k50 = await person(Role.CUSTOMER, "CD119 many");
    for (let i = 0; i < 50; i++) {
      await mkB({
        userId: k50.user.id,
        courtId: [w.A1.id, w.B1.id][i % 2]!,
        startAt: new Date(Date.UTC(2026, 9, 1 + (i % 28), i % 20)),
      });
    }
    const c0 = await capture(() => CD(w.QL.cookie, k0.user.id));
    const c50 = await capture(() => CD(w.QL.cookie, k50.user.id));
    expect(c50.res.body.data.recentBookings).toHaveLength(5);
    expect(c50.rest.length).toBe(c0.rest.length);
    debugSql(
      "CD",
      c50.rest.map((r) => r.sql),
    );
  });
});

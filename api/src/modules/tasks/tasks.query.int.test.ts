import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  CR,
  DL,
  DT,
  MV,
  MY,
  N0,
  type TasksWorld,
  TR,
  UP,
  cleanupTasksWorld,
  mkTask,
  mkTasks,
  plus,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";
import { getStaffVenues } from "../../../test/staffFixtures";

// tasks truy vấn (test-cases mục 12 + TC-089, TC-096, TC-114, TC-128): log câu SQL, EXPLAIN,
// migration, bất biến ADR-0013. Thay prisma dùng chung bằng client bật log "query".
const { queries } = vi.hoisted(() => ({
  queries: [] as Array<{ query: string; params: string }>,
}));

// Thông báo việc chạy nền và đọc/ghi DB; tắt để không lọt vào khoảng ghi log SQL
vi.mock("../notifications/inApp.tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../notifications/inApp.tasks")>()),
  notifyTask: () => undefined,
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

const { NEW, ASSIGNED, IN_PROGRESS, DONE } = TaskStatus;
let w: TasksWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeTasks();
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

// EXPLAIN / câu SQL chỉ in khi cần soi: DEBUG_SQL=1 npm test
const debugSql = (...args: unknown[]) => {
  if (process.env["DEBUG_SQL"]) console.log(...args);
};
const noBigInt = (_k: string, v: unknown) => (typeof v === "bigint" ? Number(v) : v);
const norm = (q: string) => q.replace(/\s+/g, " ").trim();
const LOCKING = /FOR UPDATE|FOR SHARE|LOCK IN SHARE MODE/i;
const BOARD_LOCK = /^SELECT id FROM task_boards WHERE id = 1 FOR UPDATE$/i;

// Câu SQL của một request (câu đầu = requireAuth đọc users)
const capture = async <T>(run: () => PromiseLike<T>) => {
  queries.length = 0;
  const res = await run();
  const all = queries.map((q) => ({ sql: norm(q.query), params: q.params }));
  debugSql(`CAPTURE\n${all.map((q) => q.sql).join("\n")}`);
  return { res, all, sqls: all.map((q) => q.sql) };
};

// Phần transaction ghi việc: từ câu khoá task_boards tới hết (adapter không ghi BEGIN vào log)
const txPart = (sqls: string[]) => {
  const i = sqls.findIndex((q) => BOARD_LOCK.test(q));
  return i === -1 ? [] : sqls.slice(i);
};

const explain = async (sql: string, params: string) => {
  const values = (JSON.parse(params) as unknown[]).map((v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? v.replace("T", " ").replace("Z", "")
      : v,
  );
  return prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`EXPLAIN ${sql}`, ...values);
};

describe("tasks TC-126, TC-127: migration tasks_kanban và bất biến index (c)", () => {
  type Col = { name: string; type: string; nullable: string; def: string | null };
  it("tasks TC-126: cột, index, task_boards đúng 1 dòng, khoá ngoại giữ nguyên", async () => {
    const cols = await prisma.$queryRaw<Col[]>`
      SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS def
      FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks'`;
    const col = (n: string) => cols.find((c) => c.name === n)!;
    expect(col("version")).toMatchObject({ type: "int", nullable: "NO", def: "0" });
    expect(col("completed_at")).toMatchObject({ type: "datetime(3)", nullable: "YES" });
    expect(col("title").type).toBe("varchar(200)");
    const idx = await prisma.$queryRaw<Array<{ name: string; col: string; seq: number | bigint }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col, SEQ_IN_INDEX AS seq FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const map = new Map<string, string[]>();
    for (const r of idx) map.set(r.name, [...(map.get(r.name) ?? []), r.col]);
    expect(map.get("tasks_status_completed_at_idx")).toEqual(["status", "completed_at"]);
    expect(map.get("tasks_status_position_idx")).toEqual(["status", "position"]);
    const boards = await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM task_boards`;
    expect(boards.map((b) => Number(b.id))).toEqual([1]);
    const fks = await prisma.$queryRaw<Array<{ col: string; ref: string; del: string }>>`
      SELECT k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref, r.DELETE_RULE AS del
      FROM information_schema.KEY_COLUMN_USAGE k
      JOIN information_schema.REFERENTIAL_CONSTRAINTS r
        ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
      WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = 'tasks' AND k.REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY k.COLUMN_NAME`;
    expect(fks.map((f) => [f.col, f.ref, f.del])).toEqual([
      ["assignee_id", "users", "SET NULL"],
      ["booking_id", "bookings", "SET NULL"],
      ["court_id", "courts", "SET NULL"],
      ["created_by_id", "users", "RESTRICT"],
    ]);
    const sql = readFileSync(
      path.resolve(
        __dirname,
        "../../../prisma/migrations/20261124165906_tasks_kanban/migration.sql",
      ),
      "utf8",
    );
    expect(sql).toMatch(/INSERT INTO `task_boards` \(`id`\) VALUES \(1\);/);
    expect(sql).not.toMatch(/CREATE INDEX[^;]*`assignee_id`[^;]*;/);
  });

  it("tasks TC-127: không index nào có cột đầu là khoá ngoại mà chứa status / position / completed_at / version", async () => {
    const idx = await prisma.$queryRaw<Array<{ name: string; col: string }>>`
      SELECT INDEX_NAME AS name, COLUMN_NAME AS col FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' ORDER BY INDEX_NAME, SEQ_IN_INDEX`;
    const map = new Map<string, string[]>();
    for (const r of idx) map.set(r.name, [...(map.get(r.name) ?? []), r.col]);
    const FK = ["assignee_id", "created_by_id", "court_id", "booking_id"];
    for (const [name, cols] of map) {
      if (!FK.includes(cols[0]!)) continue;
      expect(
        cols.filter((c) => ["status", "position", "completed_at", "version"].includes(c)),
        name,
      ).toEqual([]);
    }
  });
});

describe("tasks TC-114, TC-128: mọi transaction ghi việc bắt đầu bằng khoá task_boards (bất biến a)", () => {
  it("tasks TC-114: move khác cột / cùng cột / đánh lại số – câu khoá đầu tiên, không khoá nào khác, 1 câu CASE", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, position: 0 });
    const g1 = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      position: 1024,
    });
    // Cột Mới hết khe: n0 (0), n1 (1) → chèn sau n0 phải đánh lại số
    const n0 = await mkTask({ createdById: w.QL.user.id, position: 0 });
    await mkTask({ createdById: w.QL.user.id, position: 1 });
    const l = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      status: IN_PROGRESS,
    });

    const cross = await capture(() => MV(w.QL.cookie, t.id, { version: 0, status: IN_PROGRESS }));
    const same = await capture(() =>
      MV(w.QL.cookie, g1.id, { version: 9, status: ASSIGNED, afterId: null }),
    );
    const renum = await capture(() =>
      MV(w.QL.cookie, l.id, { version: 0, status: NEW, afterId: n0.id }),
    );
    for (const c of [cross, same, renum]) {
      expect(c.res.status).toBe(200);
      const tx = txPart(c.sqls);
      expect(tx[0]).toMatch(BOARD_LOCK);
      // Trước câu khoá chỉ có requireAuth (và loadDemoViewer khi bật demo – ở đây tắt)
      expect(c.sqls.indexOf(tx[0]!)).toBe(1);
      expect(c.sqls[0]).toMatch(/FROM\s+sessions s JOIN users u/i);
      expect(c.sqls.filter((q) => LOCKING.test(q))).toEqual([tx[0]]);
      for (const q of c.sqls.filter((x) => /^UPDATE `?tasks`?/i.test(x))) {
        expect(q.slice(q.indexOf("WHERE"))).not.toMatch(/\(\s*SELECT/i);
      }
    }
    const renumbers = (c: { sqls: string[] }) =>
      c.sqls.filter((q) => /^UPDATE tasks SET position = CASE id/i.test(q));
    expect(renumbers(cross)).toHaveLength(0);
    expect(renumbers(same)).toHaveLength(0);
    expect(renumbers(renum)).toHaveLength(1);
    debugSql("MOVE cross", cross.sqls);
  });

  it("tasks TC-128: CR, UP, DL, TR (thành công và 409 / 422) đều bắt đầu bằng câu khoá, không khoá nào khác, lỗi → ROLLBACK", async () => {
    const a = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      courtId: w.A1.id,
    });
    const b = await mkTask({ createdById: w.QL.user.id });
    const runs = [
      await capture(() =>
        CR(w.QL.cookie, { title: "Log câu", courtId: w.A1.id, assigneeId: w.NV1.user.id }),
      ),
      await capture(() => CR(w.QL.cookie, { title: "Log câu", courtId: w.A3.id })),
      await capture(() => UP(w.QL.cookie, a.id, { version: 0, assigneeId: w.NV4.user.id })),
      await capture(() => UP(w.QL.cookie, a.id, { version: 0, title: "Cũ quá" })),
      await capture(() => TR(w.NV4.cookie, a.id, { version: 1, status: IN_PROGRESS })),
      await capture(() => TR(w.NV4.cookie, a.id, { version: 2, status: ASSIGNED })),
      await capture(() => DL(w.QL.cookie, b.id, { version: 3 })),
      await capture(() => DL(w.QL.cookie, b.id, { version: 0 })),
    ];
    expect(runs.map((r) => r.res.status)).toEqual([201, 422, 200, 409, 200, 200, 409, 204]);
    for (const r of runs) {
      const tx = txPart(r.sqls);
      expect(tx[0]).toMatch(BOARD_LOCK);
      expect(r.sqls.indexOf(tx[0]!)).toBe(1);
      expect(r.sqls.filter((q) => LOCKING.test(q))).toEqual([tx[0]]);
      if (r.res.status >= 400) expect(r.sqls.some((q) => /ROLLBACK/i.test(q))).toBe(true);
    }
  });

  it("tasks TC-128: quét tĩnh – ngoài modules/tasks không ghi / khoá tasks, task_boards; không xoá users / courts / bookings (bất biến b, d)", () => {
    const root = path.resolve(__dirname, "../..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
          if (["generated", "tasks"].includes(name)) continue;
          walk(full);
        } else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) files.push(full);
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (
        /\.(task|taskBoard)\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\b/.test(
          src,
        )
      )
        offenders.push(`${f}: ghi tasks`);
      if (/\b(INSERT INTO|UPDATE|DELETE FROM)\s+`?(tasks|task_boards)\b/i.test(src))
        offenders.push(`${f}: SQL tasks`);
      if (/FROM\s+`?(tasks|task_boards)`?[^;]*FOR (UPDATE|SHARE)/i.test(src))
        offenders.push(`${f}: khoá tasks`);
      if (/\.(user|court|booking)\.(delete|deleteMany)\b/.test(src))
        offenders.push(`${f}: xoá cha`);
      if (/DELETE FROM\s+`?(users|courts|bookings)\b/i.test(src))
        offenders.push(`${f}: SQL xoá cha`);
    }
    expect(offenders).toEqual([]);
  });
});

describe("tasks TC-089, TC-096: requireAuth chạy 1 lần; demo tắt không thêm câu", () => {
  it("tasks TC-089: MY chạy requireAuth đúng 1 lần (gắn trước /api/staff); Quản lý MY → 403; route cũ giữ quyền", async () => {
    const authCount = (sqls: string[]) =>
      sqls.filter(
        (q) => /FROM\s+sessions s JOIN users u/i.test(q) || /`users`\.`token_version`/.test(q),
      ).length;
    const mine = await capture(() => MY(w.NV1.cookie));
    expect(mine.res.status).toBe(200);
    expect(authCount(mine.sqls)).toBe(1);
    const admin = await capture(() => MY(w.QL.cookie));
    expect(admin.res.status).toBe(403);
    expect(authCount(admin.sqls)).toBe(1);
    expect((await getStaffVenues(w.QL.cookie)).status).toBe(200);
    expect((await getStaffVenues(w.NV1.cookie)).status).toBe(200);
  });

  it("tasks TC-096: chế độ demo tắt – không có câu loadDemoViewer (không đọc email tài khoản seed)", async () => {
    const c = await capture(() => CR(w.QL.cookie, { title: "Không demo" }));
    expect(c.res.status).toBe(201);
    expect(c.sqls.filter((q) => /`users`\.`email`/.test(q))).toEqual([]);
    // M-2 / M-3: rời Xong (PATCH, move, Hoàn tác), xem một việc, Việc của tôi – cũng 0 câu email
    const done = () =>
      mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, status: DONE });
    const [d1, d2, d3] = [await done(), await done(), await done()];
    for (const run of [
      () => UP(w.QL.cookie, d1.id, { version: 0, assigneeId: w.NV4.user.id }),
      () => MV(w.QL.cookie, d2.id, { version: 0, status: IN_PROGRESS }),
      () => TR(w.NV1.cookie, d3.id, { version: 0, status: IN_PROGRESS }),
      () => DT(w.QL.cookie, d1.id),
      () => MY(w.NV1.cookie),
    ]) {
      const r = await capture(run);
      expect(r.res.status).toBe(200);
      expect(r.sqls.filter((q) => /`users`\.`email`|`email` IN/.test(q))).toEqual([]);
    }
  });

  it("tasks TC-193: đường dẫn không khớp dưới /api/staff/tasks, /api/admin/tasks → 404 ngay, requireAuth 1 lần (L-3)", async () => {
    const authCount = (sqls: string[]) =>
      sqls.filter((q) => /FROM\s+sessions s JOIN users u/i.test(q)).length;
    const cases = [
      ["get", "/api/staff/tasks/khong-co", w.NV1.cookie],
      ["post", "/api/staff/tasks/5", w.NV1.cookie],
      ["put", "/api/staff/tasks/5/transition", w.NV1.cookie],
      ["get", "/api/admin/tasks/5/move", w.QL.cookie],
      ["put", "/api/admin/tasks/5", w.QL.cookie],
    ] as const;
    for (const [method, url, cookie] of cases) {
      const r = await capture(() => request(app)[method](url).set("Cookie", cookie));
      expect(r.res.status).toBe(404);
      expect(r.res.body).toEqual({
        error: { code: "NOT_FOUND", message: `Không có route ${method.toUpperCase()} ${url}` },
      });
      expect(r.res.headers["cache-control"]).toBe("no-store");
      expect(authCount(r.sqls)).toBe(1);
    }
    // Sai vai trò vẫn 403 trước 404; chưa đăng nhập 401
    expect(
      (await request(app).get("/api/staff/tasks/khong-co").set("Cookie", w.QL.cookie)).status,
    ).toBe(403);
    expect((await request(app).get("/api/admin/tasks/5/move")).status).toBe(401);
  });
});

describe("tasks TC-129, TC-130: số câu cố định, EXPLAIN", () => {
  it("tasks TC-129: BL – số câu bằng nhau với 1 và 300 việc (có / không lọc); MY 1 vs 50 việc", async () => {
    await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id, assigneeId: w.NV1.user.id });
    const one = await capture(() => BL(w.QL.cookie));
    const oneFiltered = await capture(() => BL(w.QL.cookie, { venueId: w.A.id, due: "today" }));
    const myOne = await capture(() => MY(w.NV1.cookie));
    const rows: Prisma.TaskCreateManyInput[] = [];
    const people = [w.NV1, w.NV2, w.NV4].map((p) => p.user.id);
    for (let i = 0; i < 300; i++) {
      const status = [NEW, ASSIGNED, IN_PROGRESS, DONE][i % 4]!;
      rows.push({
        title: `Việc ${i}`,
        status,
        assigneeId: status === NEW ? null : people[i % 3]!,
        createdById: w.QL.user.id,
        position: i * 1024,
        completedAt: status === DONE ? plus(N0, -i * 60_000) : null,
        courtId: i % 3 === 0 ? w.A1.id : i % 3 === 1 ? w.B1.id : null,
        bookingId: i % 3 === 2 ? w.DA.id : null,
        dueAt: i % 2 ? plus(N0, i * 60_000) : null,
      });
    }
    await mkTasks(rows);
    const many = await capture(() => BL(w.QL.cookie));
    const manyFiltered = await capture(() => BL(w.QL.cookie, { venueId: w.A.id, due: "today" }));
    const myMany = await capture(() => MY(w.NV1.cookie));
    expect(myMany.res.body.data.ASSIGNED.length).toBeGreaterThan(20);
    expect(many.sqls).toHaveLength(one.sqls.length);
    expect(manyFiltered.sqls).toHaveLength(oneFiltered.sqls.length);
    expect(myMany.sqls).toHaveLength(myOne.sqls.length);
    // 1 (requireAuth) + 4 câu chính + các câu IN (…) của include – cố định
    expect(one.sqls.length).toBeLessThanOrEqual(20);
    debugSql("BL", one.sqls);
  });

  it("tasks TC-130: EXPLAIN – cột mở dùng (status, position), Xong dùng (status, completed_at) không filesort, MY dùng index assignee_id", async () => {
    const rows: Prisma.TaskCreateManyInput[] = [];
    for (let i = 0; i < 2000; i++) {
      // Như thật: việc chưa Xong ≤ 500, việc Xong tích dần theo thời gian
      const status = [NEW, ASSIGNED, IN_PROGRESS][i % 20] ?? DONE;
      rows.push({
        title: `Nhiễu ${i}`,
        status,
        assigneeId: status === NEW ? null : [w.NV1, w.NV2, w.NV4][i % 3]!.user.id,
        createdById: w.QL.user.id,
        position: i,
        completedAt: status === DONE ? plus(N0, -i * 60_000) : null,
      });
    }
    await mkTasks(rows);
    await prisma.$executeRawUnsafe("ANALYZE TABLE tasks");
    const bl = await capture(() => BL(w.QL.cookie));
    const my = await capture(() => MY(w.NV1.cookie));
    const find = (c: { all: Array<{ sql: string; params: string }> }, re: RegExp) =>
      c.all.find((q) => re.test(q.sql))!;
    const openQ = find(
      bl,
      /^SELECT .* FROM `[^`]*`?\.?`?tasks`? WHERE .*`status` IN .*ORDER BY .*`position`/i,
    );
    const doneQ = find(bl, /^SELECT .* FROM .*tasks.* ORDER BY .*`completed_at` DESC/i);
    const myQ = find(my, /^SELECT .* FROM .*tasks.* WHERE .*`assignee_id` = \?/i);
    const planOpen = await explain(openQ.sql, openQ.params);
    const planDone = await explain(doneQ.sql, doneQ.params);
    const planMy = await explain(myQ.sql, myQ.params);
    debugSql("EXPLAIN open", JSON.stringify(planOpen, noBigInt));
    debugSql("EXPLAIN done", JSON.stringify(planDone, noBigInt));
    debugSql("EXPLAIN my", JSON.stringify(planMy, noBigInt));
    expect(planOpen[0]!["key"]).toBe("tasks_status_position_idx");
    expect(String(planOpen[0]!["Extra"] ?? "")).not.toMatch(/filesort/i);
    expect(planDone[0]!["key"]).toBe("tasks_status_completed_at_idx");
    expect(String(planDone[0]!["Extra"] ?? "")).not.toMatch(/filesort/i);
    expect(planMy[0]!["key"]).toBe("tasks_assignee_id_fkey");
  });
});

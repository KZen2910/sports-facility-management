import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  AS,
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
  boardSnapshot,
  cleanupTasksWorld,
  mkTask,
  mkUser,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks quyền (test-cases mục 8, 10): TC-083, TC-086..TC-088, TC-090, TC-103.
// TC-089 (requireAuth chạy 1 lần, gắn trước /api/staff) nằm ở tasks.query.int.test.ts (cần log SQL).
const { ASSIGNED, IN_PROGRESS } = TaskStatus;
const SECRET = process.env["JWT_SECRET"] ?? "";
let w: TasksWorld;
let taskId: number;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeTasks();
  taskId = (await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, version: 2 })).id;
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

type Call = (cookie: string | undefined) => request.Test;
// 9 route, kèm body / id sai (vai trò và phiên phải được kiểm TRƯỚC validate)
const routes = (): Array<[string, Call]> => [
  ["BL", (c) => BL(c, { due: "abc" })],
  ["AS", (c) => AS(c, { venueId: "abc" })],
  ["DT", (c) => DT(c, "abc")],
  ["CR", (c) => CR(c, { status: "DONE" })],
  ["UP", (c) => UP(c, "abc", { status: "DONE" })],
  ["MV", (c) => MV(c, "abc", { status: "x" })],
  ["DL", (c) => DL(c, "abc", { version: "x" })],
  ["MY", (c) => MY(c)],
  ["TR", (c) => TR(c, "abc", { status: "NEW" })],
];
const adminRoutes = () => routes().filter(([n]) => !["MY", "TR"].includes(n));
const staffRoutes = () => routes().filter(([n]) => ["MY", "TR"].includes(n));

describe("tasks TC-086: 401 cả 9 route", () => {
  it("không cookie / ký sai / hết hạn / tăng token_version / tài khoản ngừng → 401, no-store", async () => {
    const t = Math.floor(Date.now() / 1000);
    const expired = jwt.sign(
      { sub: String(w.QL.user.id), role: "ADMIN", tv: 0, iat: t - 100, exp: t - 1 },
      SECRET,
      { algorithm: "HS256" },
    );
    const forged = jwt.sign(
      { sub: String(w.QL.user.id), role: "ADMIN", tv: 0 },
      "khoa-sai-0123456789",
      {
        algorithm: "HS256",
      },
    );
    const bumped = await mkUser(Role.ADMIN, "Bị tăng tv");
    await prisma.user.update({ where: { id: bumped.user.id }, data: { tokenVersion: 1 } });
    const off = await mkUser(Role.ADMIN, "Đã ngừng");
    await prisma.user.update({ where: { id: off.user.id }, data: { isActive: false } });
    const before = await boardSnapshot();
    for (const [name, call] of routes()) {
      for (const cookie of [
        undefined,
        `access_token=${forged}`,
        `access_token=${expired}`,
        bumped.cookie,
        off.cookie,
      ]) {
        const res = await call(cookie);
        expect(res.status, `${name} ${cookie ?? "không cookie"}`).toBe(401);
        expect(["UNAUTHORIZED", "SESSION_EXPIRED"]).toContain(res.body.error.code);
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    }
    expect(await boardSnapshot()).toEqual(before);
  });
});

describe("tasks TC-083, TC-087: 403 sai vai trò, trước validate", () => {
  it("7 route Quản lý × NV1, KA → 403 FORBIDDEN (không 400 / 404)", async () => {
    const before = await boardSnapshot();
    for (const [name, call] of adminRoutes()) {
      for (const who of [w.NV1, w.KA]) {
        const res = await call(who.cookie);
        expect(res.status, `${name} ${who.user.role}`).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    }
    expect(await boardSnapshot()).toEqual(before);
  });

  it("tasks TC-083: Quản lý / khách gọi API nhân viên → 403", async () => {
    const before = await boardSnapshot();
    for (const [name, call] of staffRoutes()) {
      for (const who of [w.QL, w.KA]) {
        const res = await call(who.cookie);
        expect(res.status, `${name} ${who.user.role}`).toBe(403);
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    }
    // body hợp lệ cũng bị chặn
    const res = await TR(w.QL.cookie, taskId, { version: 2, status: IN_PROGRESS });
    expect(res.status).toBe(403);
    expect(await boardSnapshot()).toEqual(before);
  });
});

describe("tasks TC-088: vai trò đọc lại mỗi request; người tạo từ phiên", () => {
  it("ADMIN → STAFF → 403 → ADMIN → 200; header / query không đổi được người tạo", async () => {
    expect((await BL(w.QL2.cookie)).status).toBe(200);
    await prisma.user.update({ where: { id: w.QL2.user.id }, data: { role: Role.STAFF } });
    try {
      expect((await BL(w.QL2.cookie)).status).toBe(403);
      expect((await CR(w.QL2.cookie, { title: "Abc" })).status).toBe(403);
    } finally {
      await prisma.user.update({ where: { id: w.QL2.user.id }, data: { role: Role.ADMIN } });
    }
    expect((await BL(w.QL2.cookie)).status).toBe(200);
    const res = await CR(w.QL.cookie, { title: "Người tạo từ phiên" })
      .set("X-User-Id", String(w.QL2.user.id))
      .query({ createdById: w.QL2.user.id });
    expect(res.status).toBe(201);
    const row = await prisma.task.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.createdById).toBe(w.QL.user.id);
  });
});

describe("tasks TC-090: Cache-Control no-store ở mọi response", () => {
  it("200 / 201 / 204 / 400 / 401 / 403 / 404 / 409 / 422", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, version: 1 });
    const responses = [
      await BL(w.QL.cookie),
      await AS(w.QL.cookie),
      await DT(w.QL.cookie, t.id),
      await CR(w.QL.cookie, { title: "Abc" }),
      await UP(w.QL.cookie, t.id, { version: 1, title: "Abc" }),
      await MV(w.QL.cookie, t.id, { version: 2, status: ASSIGNED }),
      await MY(w.NV1.cookie),
      await TR(w.NV1.cookie, t.id, { version: 2, status: IN_PROGRESS }),
      await DL(w.QL.cookie, t.id, { version: 3 }),
      await CR(w.QL.cookie, { title: "a" }),
      await CR(undefined, { title: "Abc" }),
      await CR(w.NV1.cookie, { title: "Abc" }),
      await DT(w.QL.cookie, t.id),
      await UP(w.QL.cookie, taskId, { version: 0, title: "Abc" }),
      await CR(w.QL.cookie, { title: "Abc", courtId: w.A3.id }),
    ];
    expect(responses.map((r) => r.status)).toEqual([
      200, 200, 200, 201, 200, 200, 200, 200, 204, 400, 401, 403, 404, 409, 422,
    ]);
    for (const r of responses) expect(r.headers["cache-control"]).toBe("no-store");
  });
});

describe("tasks TC-103: mọi body ghi strict", () => {
  it.each(["createdById", "position", "completedAt", "isAdmin", "userId", "constructor"])(
    "CR, UP, MV, TR + %s → 400 trường không được phép; bảng không đổi",
    async (key) => {
      const before = await boardSnapshot();
      const calls = [
        CR(w.QL.cookie, { title: "Abc", [key]: 1 }),
        UP(w.QL.cookie, taskId, { version: 2, title: "Abc", [key]: 1 }),
        MV(w.QL.cookie, taskId, { version: 2, status: IN_PROGRESS, [key]: 1 }),
        TR(w.NV1.cookie, taskId, { version: 2, status: IN_PROGRESS, [key]: 1 }),
      ];
      for (const res of await Promise.all(calls.map((c) => Promise.resolve(c)))) {
        expect(res.status).toBe(400);
        expect(res.body.error.details).toEqual([
          { field: "", message: "Dữ liệu có trường không được phép" },
        ]);
      }
      expect(await boardSnapshot()).toEqual(before);
    },
  );

  it("__proto__ JSON thô ở CR, UP, MV, TR → 400", async () => {
    const raw = (req: request.Test, json: string) =>
      req.set("Content-Type", "application/json").send(json);
    const proto = '"__proto__":{"status":"DONE"}';
    for (const res of [
      await raw(CR(w.QL.cookie), `{${proto},"title":"Abc"}`),
      await raw(UP(w.QL.cookie, taskId), `{${proto},"version":2,"title":"Abc"}`),
      await raw(MV(w.QL.cookie, taskId), `{${proto},"version":2,"status":"IN_PROGRESS"}`),
      await raw(TR(w.NV1.cookie, taskId), `{${proto},"version":2,"status":"IN_PROGRESS"}`),
    ]) {
      expect(res.status).toBe(400);
    }
  });
});

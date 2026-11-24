import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import {
  MISSING_ID,
  N0,
  type TasksWorld,
  cleanupTasksWorld,
  mkTask,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";
import { createStaffLimiter } from "../staff/staff.rateLimit";
import { createStaffRouter } from "../staff/staff.routes";
import {
  TASKS_WRITE_USER_LIMIT,
  createTasksWriteLimiter,
  tasksWriteLimitFor,
  tasksWriteRateKey,
} from "./tasks.rateLimit";
import { createTaskRouters } from "./tasks.routes";

// tasks giới hạn ghi (test-cases mục 9): TC-087 (phần limiter), TC-098..TC-100.
// Chế độ demo + 403 demo đếm vào limiter: dùng env thật (demo tắt) cho phần lớn; ca demo dựng service
// với vi.mock ở tasks.demo.int.test.ts – ở đây kiểm "403 demo cũng đếm" bằng mock riêng bên dưới.
const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-rl-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [DEMO_ADMIN] }));

let w: TasksWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld({ demoAdmin: DEMO_ADMIN });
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

// App thu nhỏ: CHUNG một instance writeLimiter cho admin + staff, staffLimiter chung với /api/staff
const appWith = ({ write = 1000, staff = 1000 }: { write?: number; staff?: number }) => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  const staffLimiter = createStaffLimiter(staff);
  const r = createTaskRouters({ writeLimiter: createTasksWriteLimiter(write), staffLimiter });
  a.use("/api/staff/tasks", r.staff);
  a.use("/api/staff", createStaffRouter({ limiter: staffLimiter }));
  a.use("/api/admin/tasks", r.admin);
  a.use(errorHandler);
  return a;
};

const TOO_MANY = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  },
};

describe("tasks TC-098: một bộ đếm chung, đếm mọi kết quả", () => {
  it("lượt 6 → 429; GET không tốn lượt; tài khoản khác không ảnh hưởng; nhân viên dùng cùng limiter; 403 demo cũng đếm", async () => {
    const a = appWith({ write: 5 });
    const t = await mkTask({ createdById: w.QL.user.id, version: 2 });
    const ql = (req: request.Test) => req.set("Cookie", w.QL.cookie);
    // 5 lần với đủ loại kết quả: 201, 400, 404, 409, 422
    expect((await ql(request(a).post("/api/admin/tasks")).send({ title: "Một" })).status).toBe(201);
    expect(
      (await ql(request(a).patch(`/api/admin/tasks/${t.id}`)).send({ version: 2 })).status,
    ).toBe(400);
    expect(
      (
        await ql(request(a).post(`/api/admin/tasks/${MISSING_ID}/move`)).send({
          version: 0,
          status: "DONE",
        })
      ).status,
    ).toBe(404);
    expect(
      (await ql(request(a).delete(`/api/admin/tasks/${t.id}`)).query({ version: 1 })).status,
    ).toBe(409);
    expect(
      (
        await ql(request(a).patch(`/api/admin/tasks/${t.id}`)).send({
          version: 2,
          courtId: w.A3.id,
        })
      ).status,
    ).toBe(422);
    // GET không bị chặn
    for (let i = 0; i < 5; i++) {
      expect((await ql(request(a).get("/api/admin/tasks"))).status).toBe(200);
      expect((await ql(request(a).get("/api/admin/tasks/assignees"))).status).toBe(200);
      expect((await ql(request(a).get(`/api/admin/tasks/${t.id}`))).status).toBe(200);
    }
    const before = await prisma.task.count();
    const sixth = await ql(request(a).post("/api/admin/tasks")).send({ title: "Sáu" });
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual(TOO_MANY);
    expect(sixth.headers["cache-control"]).toBe("no-store");
    expect(sixth.headers["ratelimit"] ?? sixth.headers["ratelimit-policy"]).toBeDefined();
    expect(await prisma.task.count()).toBe(before);
    // Tài khoản khác
    expect(
      (await request(a).post("/api/admin/tasks").set("Cookie", w.QL2.cookie).send({ title: "QL2" }))
        .status,
    ).toBe(201);
    // Nhân viên: 5 lần TR (404) rồi lần 6 → 429
    for (let i = 0; i < 5; i++) {
      const r = await request(a)
        .post(`/api/staff/tasks/${MISSING_ID}/transition`)
        .set("Cookie", w.NV1.cookie)
        .send({ version: 0, status: "IN_PROGRESS" });
      expect(r.status).toBe(404);
    }
    const nv6 = await request(a)
      .post(`/api/staff/tasks/${MISSING_ID}/transition`)
      .set("Cookie", w.NV1.cookie)
      .send({ version: 0, status: "IN_PROGRESS" });
    expect(nv6.status).toBe(429);
    // Quản lý demo: 5 lần 403 demo rồi lần 6 → 429
    for (let i = 0; i < 5; i++) {
      const r = await request(a)
        .patch(`/api/admin/tasks/${t.id}`)
        .set("Cookie", w.QLD.cookie)
        .send({ version: 2, title: "Demo" });
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    }
    const demo6 = await request(a)
      .patch(`/api/admin/tasks/${t.id}`)
      .set("Cookie", w.QLD.cookie)
      .send({ version: 2, title: "Demo" });
    expect(demo6.status).toBe(429);
  });

  it("tasks TC-087: sai vai trò → 403 mãi, không 429 (limiter sau kiểm vai trò)", async () => {
    const a = appWith({ write: 2 });
    for (let i = 0; i < 6; i++) {
      const r = await request(a)
        .post("/api/admin/tasks")
        .set("Cookie", w.KA.cookie)
        .send({ title: "Abc" });
      expect(r.status).toBe(403);
      const s = await request(a)
        .post("/api/admin/tasks/1/move")
        .set("Cookie", w.NV1.cookie)
        .send({});
      expect(s.status).toBe(403);
    }
  });
});

describe("tasks TC-099: giá trị thật", () => {
  it("production 120 / 15 phút, test 1000; khoá tasks:user:<id>", () => {
    expect(TASKS_WRITE_USER_LIMIT).toBe(120);
    expect(tasksWriteLimitFor("production")).toEqual({
      windowMs: 900_000,
      limit: 120,
      message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    });
    expect(tasksWriteLimitFor("test").limit).toBe(1000);
    const req = { user: { id: 42 } } as unknown as Parameters<typeof tasksWriteRateKey>[0];
    expect(tasksWriteRateKey(req)).toBe("tasks:user:42");
  });
});

describe("tasks TC-100: staffLimiter chung bộ đếm với /api/staff", () => {
  it("3 lần /api/staff/venues + 3 lần MY với hạn mức 5 → lần MY thứ 3 bị 429", async () => {
    const a = appWith({ staff: 5 });
    for (let i = 0; i < 3; i++) {
      expect((await request(a).get("/api/staff/venues").set("Cookie", w.NV1.cookie)).status).toBe(
        200,
      );
    }
    expect((await request(a).get("/api/staff/tasks").set("Cookie", w.NV1.cookie)).status).toBe(200);
    expect((await request(a).get("/api/staff/tasks").set("Cookie", w.NV1.cookie)).status).toBe(200);
    expect((await request(a).get("/api/staff/tasks").set("Cookie", w.NV1.cookie)).status).toBe(429);
  });
});

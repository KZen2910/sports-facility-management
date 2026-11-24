import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  CR,
  DL,
  MISSING_ID,
  MV,
  N0,
  type TasksWorld,
  TR,
  UP,
  boardSnapshot,
  cleanupTasksWorld,
  mkTask,
  taskRow,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks tài khoản demo (test-cases mục 9): TC-093..TC-097. DEMO_READONLY_EMAILS và danh sách seed
// thay bằng email ngẫu nhiên (vi.mock): demo gồm QLD; seed gồm QLD, QLS, NVS.
const { DEMO_ADMIN, SEED_ADMIN, SEED_STAFF } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-demo-admin-${r()}@test.local`,
    SEED_ADMIN: `test-seed-admin-${r()}@test.local`,
    SEED_STAFF: `test-seed-staff-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({
  SEED_ACCOUNT_EMAILS: [DEMO_ADMIN, SEED_ADMIN, SEED_STAFF],
}));

const { NEW, ASSIGNED, IN_PROGRESS, DONE } = TaskStatus;
const DEMO = {
  error: {
    code: "DEMO_ACCOUNT_READONLY",
    message: "Tài khoản demo không được thực hiện thao tác này",
  },
};
let w: TasksWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld({ demoAdmin: DEMO_ADMIN, seedAdmin: SEED_ADMIN, seedStaff: SEED_STAFF });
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

describe("tasks TC-093: Quản lý demo được phép với việc seed", () => {
  it("tạo / giao NVS / gắn đơn khách thật; sửa, kéo, xoá việc của QLS và của chính mình", async () => {
    const c1 = await CR(w.QLD.cookie, { title: "Demo tạo" });
    expect(c1.status).toBe(201);
    const c2 = await CR(w.QLD.cookie, {
      title: "Demo giao",
      courtId: w.A1.id,
      assigneeId: w.NVS.user.id,
    });
    expect(c2.status).toBe(201);
    const c3 = await CR(w.QLD.cookie, { title: "Demo gắn đơn", bookingId: w.DA.id });
    expect(c3.status).toBe(201);
    const json = JSON.stringify(c3.body);
    expect(json).not.toContain(w.KA.user.email);
    expect(json).not.toContain("Nguyễn Khách An");
    expect(json).not.toContain("0901234567");
    expect(json).not.toMatch(/\*\*\*/);

    const seedTask = await mkTask({
      createdById: w.QLS.user.id,
      assigneeId: w.NVS.user.id,
      courtId: w.A1.id,
    });
    expect(
      (await UP(w.QLD.cookie, seedTask.id, { version: 0, title: "Sửa việc seed" })).status,
    ).toBe(200);
    expect((await MV(w.QLD.cookie, seedTask.id, { version: 1, status: IN_PROGRESS })).status).toBe(
      200,
    );
    expect((await UP(w.QLD.cookie, seedTask.id, { version: 2, assigneeId: null })).status).toBe(
      200,
    );
    expect((await DL(w.QLD.cookie, seedTask.id, { version: 3 })).status).toBe(204);

    const own = c2.body.data as { id: number; version: number };
    expect((await UP(w.QLD.cookie, own.id, { version: 0, title: "Sửa của mình" })).status).toBe(
      200,
    );
    expect((await MV(w.QLD.cookie, own.id, { version: 1, status: DONE })).status).toBe(200);
    expect((await DL(w.QLD.cookie, own.id, { version: 2 })).status).toBe(204);
  });
});

describe("tasks TC-094, TC-097: Quản lý demo bị chặn (Q-QA-01)", () => {
  it("tasks TC-094: việc Quản lý thật tạo; giao nhân viên không seed → 403, không đổi gì", async () => {
    const real = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NVS.user.id,
      position: 0,
    });
    const seedNew = await mkTask({ createdById: w.QLS.user.id, courtId: w.A1.id });
    const seedG = await mkTask({
      createdById: w.QLS.user.id,
      assigneeId: w.NVS.user.id,
      courtId: w.A1.id,
      position: 1024,
    });
    const before = await boardSnapshot();
    const count = await prisma.task.count();
    for (const res of [
      await UP(w.QLD.cookie, real.id, { version: 0, title: "Abc" }),
      await MV(w.QLD.cookie, real.id, { version: 0, status: ASSIGNED, afterId: null }),
      await MV(w.QLD.cookie, real.id, { version: 0, status: IN_PROGRESS }),
      await DL(w.QLD.cookie, real.id, { version: 0 }),
      await CR(w.QLD.cookie, { title: "Giao thật", courtId: w.A1.id, assigneeId: w.NV1.user.id }),
      await UP(w.QLD.cookie, seedG.id, { version: 0, assigneeId: w.NV1.user.id }),
      await MV(w.QLD.cookie, seedNew.id, {
        version: 0,
        status: ASSIGNED,
        assigneeId: w.NV1.user.id,
      }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual(DEMO);
    }
    expect(await boardSnapshot()).toEqual(before);
    expect(await prisma.task.count()).toBe(count);
  });

  it("tasks TC-097: việc seed đang giao cho nhân viên thật → 403 mọi thao tác ghi", async () => {
    const t = await mkTask({ createdById: w.QLS.user.id, courtId: w.A1.id });
    expect((await UP(w.QL.cookie, t.id, { version: 0, assigneeId: w.NV1.user.id })).status).toBe(
      200,
    );
    const before = await taskRow(t.id);
    for (const res of [
      await UP(w.QLD.cookie, t.id, { version: 1, title: "Abc" }),
      await MV(w.QLD.cookie, t.id, { version: 1, status: IN_PROGRESS }),
      await DL(w.QLD.cookie, t.id, { version: 1 }),
    ]) {
      expect(res.body).toEqual(DEMO);
    }
    expect(await taskRow(t.id)).toEqual(before);
  });
});

describe("tasks TC-095: thứ tự lỗi với demo (Q-QA-02)", () => {
  it("404 → 403 demo → 409 → 422; 400 schema trước tất cả", async () => {
    const real = await mkTask({ createdById: w.QL.user.id, version: 3 });
    const seed = await mkTask({ createdById: w.QLS.user.id, version: 3 });
    expect((await UP(w.QLD.cookie, MISSING_ID, { version: 0, title: "Abc" })).body.error.code).toBe(
      "TASK_NOT_FOUND",
    );
    expect((await UP(w.QLD.cookie, real.id, { version: 1, title: "Abc" })).body).toEqual(DEMO);
    expect((await MV(w.QLD.cookie, real.id, { version: 3, status: IN_PROGRESS })).body).toEqual(
      DEMO,
    );
    expect((await UP(w.QLD.cookie, real.id, { version: 3, title: "a" })).status).toBe(400);
    expect((await UP(w.QLD.cookie, seed.id, { version: 1, title: "Abc" })).body.error.code).toBe(
      "TASK_CHANGED",
    );
    expect(
      (await MV(w.QLD.cookie, seed.id, { version: 3, status: IN_PROGRESS })).body.error.code,
    ).toBe("TASK_ASSIGNEE_REQUIRED");
    expect((await TR(w.NVS.cookie, seed.id, { version: 3, status: IN_PROGRESS })).status).toBe(404);
    void NEW;
  });
});

describe("tasks TC-096: nhân viên demo cập nhật việc của mình như thường", () => {
  it("NVS (seed STAFF – tự là demo khi bật chế độ demo) chuyển bước → 200", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NVS.user.id });
    const res = await TR(w.NVS.cookie, t.id, { version: 0, status: IN_PROGRESS });
    expect(res.status).toBe(200);
  });
});

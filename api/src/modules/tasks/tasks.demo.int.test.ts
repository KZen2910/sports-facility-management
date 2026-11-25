import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  CR,
  DL,
  DT,
  MISSING_ID,
  MV,
  MY,
  N0,
  type TasksWorld,
  TR,
  UP,
  boardSnapshot,
  cleanupTasksWorld,
  mkTask,
  mkTasks,
  taskRow,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks tài khoản demo (test-cases mục 9): TC-093..TC-097; sửa theo review: TC-191 (M-2), TC-192
// (M-3, L-5). DEMO_READONLY_EMAILS và danh sách seed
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

// ----- Sửa theo review bảo mật (2026-11-25) -----
const seedOpen = (n: number, createdById: number) =>
  mkTasks(
    Array.from({ length: n }, (_, i) => ({
      title: `Seed mở ${i}`,
      status: NEW,
      createdById,
      position: i * 1024,
      version: 0,
    })),
  );
const DEMO_LIMIT = {
  error: { code: "TASK_LIMIT_REACHED", message: "Bản demo đã đạt giới hạn 50 công việc chưa xong" },
};

describe("tasks TC-191: chế độ demo – việc chưa Xong do tài khoản seed tạo tối đa 50 (M-2)", () => {
  it("tạo: đủ 50 việc seed chưa Xong → 422 demo; việc Xong / việc Quản lý thật không tính", async () => {
    await seedOpen(49, w.QLS.user.id);
    // 49 seed mở + nhiều việc Xong seed + việc mở của Quản lý thật → còn tạo được 1
    await mkTasks(
      Array.from({ length: 10 }, (_, i) => ({
        title: `Seed xong ${i}`,
        status: DONE,
        assigneeId: w.NVS.user.id,
        createdById: w.QLS.user.id,
        position: 0,
        version: 0,
        completedAt: N0,
      })),
    );
    await mkTask({ createdById: w.QL.user.id });
    expect((await CR(w.QLD.cookie, { title: "Việc thứ 50" })).status).toBe(201);
    const count = await prisma.task.count();
    const over = await CR(w.QLD.cookie, { title: "Việc thứ 51" });
    expect(over.status).toBe(422);
    expect(over.body).toEqual(DEMO_LIMIT);
    // Tài khoản seed khác (QLS, tự là demo) cũng bị chặn; Quản lý thật vẫn tạo được
    expect((await CR(w.QLS.cookie, { title: "Seed 51" })).body).toEqual(DEMO_LIMIT);
    expect(await prisma.task.count()).toBe(count);
    expect((await CR(w.QL.cookie, { title: "Quản lý thật" })).status).toBe(201);
  });

  it("rời Xong (PATCH, move, nhân viên Hoàn tác) việc seed khi đủ 50 → 422 demo, không đổi gì; việc không phải seed → 200", async () => {
    await seedOpen(50, w.QLS.user.id);
    const doneSeed = () =>
      mkTask({ createdById: w.QLS.user.id, assigneeId: w.NVS.user.id, status: DONE });
    const [a, b, c] = [await doneSeed(), await doneSeed(), await doneSeed()];
    const before = await boardSnapshot();
    for (const res of [
      await UP(w.QLD.cookie, a.id, { version: 0, assigneeId: null }),
      await MV(w.QLD.cookie, b.id, { version: 0, status: IN_PROGRESS }),
      await TR(w.NVS.cookie, c.id, { version: 0, status: IN_PROGRESS }),
      // Quản lý thật đưa việc seed ra khỏi Xong cũng bị chặn (bất biến ≤ 50 luôn đúng)
      await MV(w.QL.cookie, b.id, { version: 0, status: IN_PROGRESS }),
    ]) {
      expect(res.status).toBe(422);
      expect(res.body).toEqual(DEMO_LIMIT);
    }
    expect(await boardSnapshot()).toEqual(before);
    // Sửa tiêu đề việc Xong (không rời Xong) vẫn được
    expect((await UP(w.QLD.cookie, a.id, { version: 0, title: "Vẫn Xong" })).status).toBe(200);
    // Việc Quản lý thật tạo giao cho NVS: Hoàn tác được
    const real = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NVS.user.id,
      status: DONE,
    });
    expect((await TR(w.NVS.cookie, real.id, { version: 0, status: IN_PROGRESS })).status).toBe(200);
  });

  it("giới hạn 500 toàn bảng vẫn kiểm trước (câu 500)", async () => {
    await mkTasks(
      Array.from({ length: 500 }, (_, i) => ({
        title: `Mở ${i}`,
        status: NEW,
        createdById: w.QL.user.id,
        position: i * 1024,
      })),
    );
    const res = await CR(w.QLD.cookie, { title: "Đầy" });
    expect(res.body.error).toEqual({
      code: "TASK_LIMIT_REACHED",
      message: "Đã đạt giới hạn 500 công việc chưa xong",
    });
  });
});

describe("tasks TC-192: người xem demo không thấy mô tả của việc không do tài khoản seed tạo (M-3)", () => {
  it("GET /:id, response ghi, Việc của tôi: description null + descriptionHidden; việc seed thấy đủ", async () => {
    const real = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NVS.user.id,
      description: "Mã cửa kho 1234",
    });
    const seed = await mkTask({
      createdById: w.QLS.user.id,
      assigneeId: w.NVS.user.id,
      description: "Mang lưới dự phòng",
    });
    const hidden = { description: null, descriptionHidden: true };
    const shown = { description: "Mang lưới dự phòng", descriptionHidden: false };

    // Quản lý demo xem chi tiết
    expect((await DT(w.QLD.cookie, real.id)).body.data).toMatchObject(hidden);
    expect((await DT(w.QLD.cookie, seed.id)).body.data).toMatchObject(shown);
    // Quản lý seed (tự là demo khi bật demo) cũng bị ẩn; Quản lý thật thấy đủ
    expect((await DT(w.QLS.cookie, real.id)).body.data).toMatchObject(hidden);
    expect((await DT(w.QL.cookie, real.id)).body.data).toMatchObject({
      description: "Mã cửa kho 1234",
      descriptionHidden: false,
    });

    // Nhân viên demo (NVS): Việc của tôi + response chuyển bước
    const my = await MY(w.NVS.cookie);
    const find = (id: number) =>
      (my.body.data.ASSIGNED as Array<{ id: number }>).find((t) => t.id === id);
    expect(find(real.id)).toMatchObject(hidden);
    expect(find(seed.id)).toMatchObject(shown);
    const tr = await TR(w.NVS.cookie, real.id, { version: 0, status: IN_PROGRESS });
    expect(tr.status).toBe(200);
    expect(tr.body.data).toMatchObject(hidden);
    expect(JSON.stringify([my.body, tr.body])).not.toContain("1234");

    // Response ghi của Quản lý demo (việc seed – được phép) vẫn thấy mô tả
    const up = await UP(w.QLD.cookie, seed.id, { version: 0, title: "Sửa việc seed" });
    expect(up.body.data).toMatchObject(shown);
    const created = await CR(w.QLD.cookie, { title: "Demo tạo", description: "Ghi chú demo" });
    expect(created.body.data).toMatchObject({
      description: "Ghi chú demo",
      descriptionHidden: false,
    });
    // DB không đổi mô tả thật
    expect((await taskRow(real.id))!.description).toBe("Mã cửa kho 1234");
  });

  it("bảng không trả mô tả cho mọi người xem (L-5)", async () => {
    await mkTask({ createdById: w.QL.user.id, description: "Mã cửa kho 1234" });
    for (const cookie of [w.QLD.cookie, w.QL.cookie]) {
      const res = await BL(cookie);
      expect(JSON.stringify(res.body)).not.toContain("1234");
      expect(res.body.data.columns.NEW[0]).not.toHaveProperty("description");
    }
  });
});

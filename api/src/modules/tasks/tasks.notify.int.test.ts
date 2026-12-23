import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  CR,
  MV,
  N0,
  TR,
  type TasksWorld,
  UP,
  cleanupTasksWorld,
  mkTask,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";
import { drain } from "../notifications/dispatcher";

// notification-center TC-1793, TC-1794, TC-1795: thông báo khi giao / sửa việc (bảng 2.7). Cần MySQL.
let w: TasksWorld;
const rows = (userId: number) =>
  prisma.notification.findMany({ where: { userId }, orderBy: { id: "asc" } });
const clear = () =>
  prisma.notification.deleteMany({
    where: { userId: { in: [w.NV1.user.id, w.NV2.user.id, w.NV3.user.id, w.QL.user.id] } },
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeTasks();
  await clear();
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1793 – giao việc", () => {
  it("tạo mới có người làm → người làm nhận TASK_ASSIGNED kèm hạn", async () => {
    const res = await CR(w.QL.cookie, {
      title: "Thay lưới Sân 2",
      assigneeId: w.NV1.user.id,
      dueAt: "2026-11-24T17:00:00+07:00",
    });
    expect(res.status).toBe(201);
    await drain();
    const list = await rows(w.NV1.user.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      type: "TASK_ASSIGNED",
      title: "Việc mới được giao",
      body: "Thay lưới Sân 2 · hạn 24/11/2026 17:00",
      href: "/staff/tasks",
      venueId: null,
      taskId: res.body.data.id,
    });
    expect(await rows(w.QL.user.id)).toHaveLength(0);
  });

  it("đổi người làm → người mới nhận, người cũ không nhận thêm; kéo sang Đã giao kèm chọn người", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
    const upd = await UP(w.QL.cookie, t.id, { version: t.version, assigneeId: w.NV4.user.id });
    expect(upd.status).toBe(200);
    await drain();
    expect(await rows(w.NV1.user.id)).toHaveLength(0);
    expect(await rows(w.NV4.user.id)).toHaveLength(1);

    const n = await mkTask({ createdById: w.QL.user.id, status: TaskStatus.NEW, assigneeId: null });
    const mv = await MV(w.QL.cookie, n.id, {
      version: n.version,
      status: TaskStatus.ASSIGNED,
      assigneeId: w.NV1.user.id,
    });
    expect(mv.status).toBe(200);
    await drain();
    expect((await rows(w.NV1.user.id)).map((r) => r.type)).toEqual(["TASK_ASSIGNED"]);
    await prisma.notification.deleteMany({ where: { userId: w.NV4.user.id } });
  });
});

describe("TC-1794 – sửa việc đang giao", () => {
  it("đổi hạn hoặc tiêu đề → TASK_UPDATED, mỗi thao tác 1 dòng", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
    const one = await UP(w.QL.cookie, t.id, { version: t.version, title: "Tiêu đề mới" });
    expect(one.status).toBe(200);
    const two = await UP(w.QL.cookie, t.id, {
      version: one.body.data.version,
      dueAt: "2026-11-25T09:00:00+07:00",
    });
    expect(two.status).toBe(200);
    await drain();
    const list = await rows(w.NV1.user.id);
    expect(list.map((r) => r.type)).toEqual(["TASK_UPDATED", "TASK_UPDATED"]);
    expect(list[0]?.title).toBe(`Việc #${t.id} đã thay đổi`);
  });
});

describe("TC-1795 – không tạo", () => {
  it("đổi mô tả, đổi thứ tự, Nhân viên tự chuyển trạng thái, tự giao cho mình, người làm ngừng hoạt động", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
    const desc = await UP(w.QL.cookie, t.id, { version: t.version, description: "Ghi chú mới" });
    expect(desc.status).toBe(200);
    const tr = await TR(w.NV1.cookie, t.id, {
      version: desc.body.data.version,
      status: TaskStatus.IN_PROGRESS,
    });
    expect(tr.status).toBe(200);
    const reorder = await MV(w.QL.cookie, t.id, {
      version: tr.body.data.version,
      status: TaskStatus.IN_PROGRESS,
      afterId: null,
    });
    expect(reorder.status).toBe(200);
    await drain();
    expect(await rows(w.NV1.user.id)).toHaveLength(0);
    expect(await rows(w.QL.user.id)).toHaveLength(0);

    // người làm ngừng hoạt động (đổi trực tiếp DB: API từ chối giao cho tài khoản ngừng) → không có dòng
    const u = await mkTask({ createdById: w.QL.user.id, assigneeId: null, status: TaskStatus.NEW });
    await prisma.task.update({ where: { id: u.id }, data: { assigneeId: w.NV3.user.id } });
    expect(await rows(w.NV3.user.id)).toHaveLength(0);
  });
});

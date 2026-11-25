import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  DAY,
  DL,
  DT,
  HOUR,
  MISSING_ID,
  MV,
  MY,
  N0,
  TASK_VIEW_KEYS,
  type TasksWorld,
  TR,
  UP,
  allIds,
  cleanupTasksWorld,
  columnIds,
  detailsOf,
  mkTask,
  mkTasks,
  mkUser,
  plus,
  taskRow,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks nhân viên (test-cases mục 7): TC-074..TC-083.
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

const by = () => w.QL.user.id;
const nv1 = () => w.NV1.user.id;
const ids = (xs: Array<{ id: number }>) => xs.map((x) => x.id);

describe("tasks TC-074..TC-076, TC-082: GET /api/staff/tasks", () => {
  it("tasks TC-074: chỉ việc của mình, đúng nhóm và thứ tự, TaskView, no-store", async () => {
    const g2 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      position: 1024,
      courtId: w.A1.id,
    });
    const g1 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      position: 0,
      dueAt: plus(N0, -HOUR),
    });
    const l1 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: IN_PROGRESS,
      bookingId: w.DA.id,
    });
    const x1 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -HOUR),
    });
    const x3 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -3 * DAY),
    });
    const x2 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -2 * DAY),
    });
    await mkTask({ createdById: by(), assigneeId: w.NV2.user.id });
    await mkTask({ createdById: by(), assigneeId: w.NV2.user.id, status: IN_PROGRESS });
    await mkTask({ createdById: by() });
    const res = await MY(w.NV1.cookie);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(res.body.data)).toEqual([
      ASSIGNED,
      IN_PROGRESS,
      DONE,
      "doneTotal",
      "doneLimit",
    ]);
    expect(res.body.data.doneTotal).toBe(3);
    expect(res.body.data.doneLimit).toBe(50);
    expect(res.body.meta).toEqual({ serverTime: N0.toISOString() });
    expect(ids(res.body.data.ASSIGNED)).toEqual([g1.id, g2.id]);
    expect(ids(res.body.data.IN_PROGRESS)).toEqual([l1.id]);
    expect(ids(res.body.data.DONE)).toEqual([x1.id, x2.id, x3.id]);
    for (const item of [
      ...res.body.data.ASSIGNED,
      ...res.body.data.IN_PROGRESS,
      ...res.body.data.DONE,
    ]) {
      expect(Object.keys(item).sort()).toEqual(TASK_VIEW_KEYS);
    }
    const json = JSON.stringify(res.body);
    expect(json).not.toContain(w.KA.user.email);
    expect(json).not.toContain("Nguyễn Khách An");
  });

  it("tasks TC-075: Xong 7 ngày – biên ≥ now − 7 ngày; Quản lý vẫn thấy cả 3", async () => {
    const edge = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -7 * DAY),
    });
    const out1 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -7 * DAY - 1),
    });
    const out2 = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: DONE,
      completedAt: plus(N0, -10 * DAY),
    });
    expect(ids((await MY(w.NV1.cookie)).body.data.DONE)).toEqual([edge.id]);
    expect(allIds(await BL(w.QL.cookie), DONE)).toEqual([edge.id, out1.id, out2.id]);
  });

  it("tasks TC-076: bị gỡ cụm vẫn thấy và chuyển được (Q4)", async () => {
    const t = await mkTask({ createdById: by(), assigneeId: nv1(), courtId: w.A1.id });
    await prisma.staffVenue.delete({
      where: { userId_venueId: { userId: nv1(), venueId: w.A.id } },
    });
    try {
      expect(ids((await MY(w.NV1.cookie)).body.data.ASSIGNED)).toEqual([t.id]);
      expect((await TR(w.NV1.cookie, t.id, { version: 0, status: IN_PROGRESS })).status).toBe(200);
    } finally {
      await prisma.staffVenue.create({ data: { userId: nv1(), venueId: w.A.id } });
    }
  });

  it("tasks TC-082: chưa có việc → 3 mảng rỗng", async () => {
    const fresh = await mkUser(Role.STAFF, "Nhân viên mới");
    const res = await MY(fresh.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      ASSIGNED: [],
      IN_PROGRESS: [],
      DONE: [],
      doneTotal: 0,
      doneLimit: 50,
    });
  });

  it("tasks TC-190: cột Xong tối đa 50 việc mới xong nhất trong 7 ngày, doneTotal đếm đủ (M-1)", async () => {
    // 60 việc Xong trong 7 ngày (mỗi việc cách nhau 1 phút) + 5 việc Xong quá 7 ngày + 2 việc mở
    const rows = Array.from({ length: 60 }, (_, i) => ({
      title: `Xong ${i}`,
      status: DONE,
      assigneeId: nv1(),
      createdById: by(),
      position: 0,
      version: 0,
      completedAt: plus(N0, -(i + 1) * 60_000),
    }));
    const old = Array.from({ length: 5 }, (_, i) => ({
      title: `Xong cũ ${i}`,
      status: DONE,
      assigneeId: nv1(),
      createdById: by(),
      position: 0,
      version: 0,
      completedAt: plus(N0, -8 * DAY - i * 60_000),
    }));
    await mkTasks([...rows, ...old]);
    const g = await mkTask({ createdById: by(), assigneeId: nv1() });
    const l = await mkTask({ createdById: by(), assigneeId: nv1(), status: IN_PROGRESS });
    const res = await MY(w.NV1.cookie);
    expect(res.status).toBe(200);
    expect(ids(res.body.data.ASSIGNED)).toEqual([g.id]);
    expect(ids(res.body.data.IN_PROGRESS)).toEqual([l.id]);
    const done = res.body.data.DONE as Array<{ title: string; completedAt: string }>;
    expect(done).toHaveLength(50);
    // Mới xong trước: Xong 0 … Xong 49; Xong 50..59 và việc quá 7 ngày không có
    expect(done.map((t) => t.title)).toEqual(Array.from({ length: 50 }, (_, i) => `Xong ${i}`));
    expect(res.body.data.doneTotal).toBe(60);
    expect(res.body.data.doneLimit).toBe(50);
  });
});

describe("tasks TC-077..TC-081: POST /api/staff/tasks/:id/transition", () => {
  it("tasks TC-077: 4 bước hợp lệ, version +1, đầu cột đích, giờ xong", async () => {
    await mkTask({
      createdById: by(),
      assigneeId: w.NV4.user.id,
      status: IN_PROGRESS,
      position: 0,
    });
    await mkTask({ createdById: by(), assigneeId: w.NV4.user.id, status: ASSIGNED, position: 0 });
    const t = await mkTask({ createdById: by(), assigneeId: nv1(), position: 2048 });
    const step = async (version: number, status: TaskStatus) => {
      const res = await TR(w.NV1.cookie, t.id, { version, status });
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.data).toMatchObject({
        status,
        version: version + 1,
        assignee: { id: nv1() },
      });
      return res;
    };
    await step(0, IN_PROGRESS);
    expect((await columnIds(IN_PROGRESS))[0]).toBe(t.id);
    const done = await step(1, DONE);
    expect(done.body.data.completedAt).toBe(N0.toISOString());
    const back = await step(2, IN_PROGRESS);
    expect(back.body.data.completedAt).toBeNull();
    expect((await columnIds(IN_PROGRESS))[0]).toBe(t.id);
    await step(3, ASSIGNED);
    expect((await columnIds(ASSIGNED))[0]).toBe(t.id);
  });

  it.each([
    [ASSIGNED, DONE],
    [DONE, ASSIGNED],
    [ASSIGNED, ASSIGNED],
    [IN_PROGRESS, IN_PROGRESS],
  ])("tasks TC-078: %s → %s → 422 (Q-QA-13)", async (from, to) => {
    const t = await mkTask({ createdById: by(), assigneeId: nv1(), status: from });
    const before = await taskRow(t.id);
    const res = await TR(w.NV1.cookie, t.id, { version: 0, status: to });
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: "TASK_TRANSITION_INVALID",
      message: "Không thể chuyển công việc sang trạng thái này",
    });
    expect(await taskRow(t.id)).toEqual(before);
  });

  it("tasks TC-079: NEW / thiếu version / trường lạ → 400", async () => {
    const t = await mkTask({ createdById: by(), assigneeId: nv1() });
    const before = await taskRow(t.id);
    expect(
      detailsOf(await TR(w.NV1.cookie, t.id, { version: 0, status: NEW })).map((d) => d.field),
    ).toEqual(["status"]);
    expect(
      detailsOf(await TR(w.NV1.cookie, t.id, { status: IN_PROGRESS })).map((d) => d.field),
    ).toEqual(["version"]);
    for (const key of ["title", "assigneeId", "dueAt", "position", "courtId"]) {
      const res = await TR(w.NV1.cookie, t.id, { version: 0, status: IN_PROGRESS, [key]: 1 });
      expect(res.status).toBe(400);
      expect(detailsOf(res)).toEqual([{ field: "", message: "Dữ liệu có trường không được phép" }]);
    }
    expect(await taskRow(t.id)).toEqual(before);
  });

  it("tasks TC-080: việc người khác / chưa giao / không tồn tại / vừa giao lại → CÙNG 404; route Quản lý 403", async () => {
    const other = await mkTask({
      createdById: by(),
      assigneeId: w.NV2.user.id,
      version: 4,
      title: "Bí mật",
    });
    const unassigned = await mkTask({ createdById: by() });
    const reassigned = await mkTask({ createdById: by(), assigneeId: nv1() });
    await prisma.task.update({ where: { id: reassigned.id }, data: { assigneeId: w.NV4.user.id } });
    const bodies = [];
    for (const id of [other.id, unassigned.id, MISSING_ID, reassigned.id]) {
      const before = id === MISSING_ID ? null : await taskRow(id);
      const res = await TR(w.NV1.cookie, id, { version: 0, status: IN_PROGRESS });
      expect(res.status).toBe(404);
      bodies.push(JSON.stringify(res.body));
      if (before) expect(await taskRow(id)).toEqual(before);
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).not.toMatch(/Bí mật|"version"/);
    for (const res of [
      await DT(w.NV1.cookie, other.id),
      await UP(w.NV1.cookie, other.id, { version: 4, title: "Abc" }),
      await MV(w.NV1.cookie, other.id, { version: 4, status: DONE }),
      await DL(w.NV1.cookie, other.id, { version: 4 }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("tasks TC-081: version cũ → 409, việc không đổi", async () => {
    const t = await mkTask({
      createdById: by(),
      assigneeId: nv1(),
      status: IN_PROGRESS,
      version: 3,
    });
    const before = await taskRow(t.id);
    const res = await TR(w.NV1.cookie, t.id, { version: 2, status: DONE });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("TASK_CHANGED");
    expect(await taskRow(t.id)).toEqual(before);
  });

  it("tasks Q-QA-04: Hoàn tác Xong → Đang làm khi đủ 500 việc chưa Xong → 422", async () => {
    await mkTasks(
      Array.from({ length: 500 }, (_, i) => ({
        title: `Mở ${i}`,
        status: NEW,
        createdById: by(),
        position: i * 1024,
      })),
    );
    const x = await mkTask({ createdById: by(), assigneeId: nv1(), status: DONE });
    const before = await taskRow(x.id);
    const res = await TR(w.NV1.cookie, x.id, { version: 0, status: IN_PROGRESS });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("TASK_LIMIT_REACHED");
    expect(await taskRow(x.id)).toEqual(before);
  });
});

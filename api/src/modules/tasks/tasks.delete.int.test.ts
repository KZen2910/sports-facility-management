import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  DL,
  DT,
  MISSING_ID,
  MY,
  N0,
  type TasksWorld,
  boardSnapshot,
  cleanupTasksWorld,
  detailsOf,
  mkTask,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks xoá việc (test-cases mục 5): TC-062..TC-065.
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

describe("tasks TC-062, TC-063: xoá hẳn, 409, 404", () => {
  it("tasks TC-062: 204 không body; biến mất khỏi BL, MY, DT; đơn gắn kèm không đổi", async () => {
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: w.DA.id } });
    const t = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      status: IN_PROGRESS,
      bookingId: w.DA.id,
      version: 2,
    });
    const res = await DL(w.QL.cookie, t.id, { version: 2 });
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(await prisma.task.findUnique({ where: { id: t.id } })).toBeNull();
    expect((await BL(w.QL.cookie)).body.data.counts.IN_PROGRESS).toBe(0);
    expect((await MY(w.NV1.cookie)).body.data.IN_PROGRESS).toEqual([]);
    expect((await DT(w.QL.cookie, t.id)).status).toBe(404);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: w.DA.id } })).toEqual(booking);
  });

  it("tasks TC-063: version cũ → 409 (việc còn); đã xoá / không tồn tại → 404", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, version: 2 });
    const stale = await DL(w.QL.cookie, t.id, { version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("TASK_CHANGED");
    expect(await prisma.task.findUnique({ where: { id: t.id } })).not.toBeNull();
    expect((await DL(w.QL.cookie, t.id, { version: 2 })).status).toBe(204);
    const again = await DL(w.QL.cookie, t.id, { version: 2 });
    const missing = await DL(w.QL.cookie, MISSING_ID, { version: 0 });
    for (const r of [again, missing]) {
      expect(r.status).toBe(404);
      expect(r.body).toEqual({
        error: {
          code: "TASK_NOT_FOUND",
          message: "Công việc không còn tồn tại. Bảng đã được tải lại.",
        },
      });
    }
  });
});

describe("tasks TC-064: deleteQuery sai → 400", () => {
  it.each([
    "",
    "version=abc",
    "version=-1",
    "version=1.5",
    "version=2147483648",
    "version=",
    "version=1&version=2",
  ])("?%s → 400 field version, không xoá", async (q) => {
    const t = await mkTask({ createdById: w.QL.user.id, version: 1 });
    const res = await DL(w.QL.cookie, t.id, q);
    expect(res.status).toBe(400);
    expect(detailsOf(res).map((d) => d.field)).toEqual(["version"]);
    expect(await prisma.task.findUnique({ where: { id: t.id } })).not.toBeNull();
  });

  it("version trong body JSON thay query → 400", async () => {
    const t = await mkTask({ createdById: w.QL.user.id });
    const res = await DL(w.QL.cookie, t.id).send({ version: 0 });
    expect(res.status).toBe(400);
    expect(await prisma.task.findUnique({ where: { id: t.id } })).not.toBeNull();
  });
});

describe("tasks TC-065: xoá việc ở mọi cột", () => {
  it.each([[NEW], [ASSIGNED], [IN_PROGRESS], [DONE]])(
    "%s → 204; việc khác không đổi",
    async (status) => {
      const assigneeId = status === NEW ? null : w.NV1.user.id;
      const others = [
        await mkTask({ createdById: w.QL.user.id, assigneeId, status, position: 0 }),
        await mkTask({ createdById: w.QL.user.id, assigneeId, status, position: 2048 }),
      ];
      const t = await mkTask({ createdById: w.QL.user.id, assigneeId, status, position: 1024 });
      const before = await boardSnapshot();
      expect((await DL(w.QL.cookie, t.id, { version: 0 })).status).toBe(204);
      expect(await boardSnapshot()).toEqual(before.filter((r) => r.id !== t.id));
      expect(others).toHaveLength(2);
    },
  );
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  CR,
  DAY,
  DL,
  MISSING_ID,
  MV,
  N0,
  type TasksWorld,
  TR,
  UP,
  allIds,
  boardSnapshot,
  cleanupTasksWorld,
  columnIds,
  detailsOf,
  mkTask,
  mkTasks,
  plus,
  taskRow,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks kéo thả (test-cases mục 4): TC-045..TC-059 (phần tích hợp).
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
const g = (position: number, extra: Parameters<typeof mkTask>[0] | object = {}) =>
  mkTask({ createdById: by(), assigneeId: nv1(), position, ...extra });
const l = (position: number, extra: object = {}) =>
  mkTask({ createdById: by(), assigneeId: nv1(), status: IN_PROGRESS, position, ...extra });

describe("tasks TC-045..TC-047: đổi cột, vị trí", () => {
  it("tasks TC-045: G → L sau #9 → vị trí 2, version +1, tải lại vẫn đúng", async () => {
    const t7 = await g(0, { version: 3 });
    const t9 = await l(0);
    const t10 = await l(1024);
    const res = await MV(w.QL.cookie, t7.id, { version: 3, status: IN_PROGRESS, afterId: t9.id });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data).toMatchObject({ version: 4, status: IN_PROGRESS });
    expect((await taskRow(t7.id))!.position).toBe(512);
    expect(allIds(await BL(w.QL.cookie), IN_PROGRESS)).toEqual([t9.id, t7.id, t10.id]);
    expect(allIds(await BL(w.QL.cookie), IN_PROGRESS)).toEqual([t9.id, t7.id, t10.id]);
  });

  it("tasks TC-046: cùng cột – version cũ vẫn 200, không tăng version; kèm assigneeId → 400", async () => {
    const t1 = await g(0);
    const t2 = await g(1024);
    const t3 = await g(2048, { version: 5 });
    const res = await MV(w.QL.cookie, t3.id, { version: 1, status: ASSIGNED, afterId: null });
    expect(res.status).toBe(200);
    expect(res.body.data.version).toBe(5);
    expect(await columnIds(ASSIGNED)).toEqual([t3.id, t1.id, t2.id]);
    expect((await taskRow(t3.id))!.position).toBe(-1024);
    const bad = await MV(w.QL.cookie, t3.id, {
      version: 5,
      status: ASSIGNED,
      afterId: t1.id,
      assigneeId: nv1(),
    });
    expect(bad.status).toBe(400);
    expect(detailsOf(bad)).toEqual([
      { field: "assigneeId", message: "Dùng ô Người làm để đổi người" },
    ]);
  });

  it("tasks TC-047: đầu cột, sau thẻ cuối, cột rỗng, afterId vắng", async () => {
    const a = await g(0);
    const b = await g(1024);
    const x = await l(0);
    expect(
      (await MV(w.QL.cookie, x.id, { version: 0, status: ASSIGNED, afterId: null })).status,
    ).toBe(200);
    expect((await taskRow(x.id))!.position).toBe(-1024);
    const y = await l(0);
    await MV(w.QL.cookie, y.id, { version: 0, status: ASSIGNED, afterId: b.id });
    expect((await taskRow(y.id))!.position).toBe(2048);
    const z = await g(5000);
    await MV(w.QL.cookie, z.id, { version: 0, status: IN_PROGRESS, afterId: null });
    expect((await taskRow(z.id))!.position).toBe(0);
    const v = await l(10);
    await MV(w.QL.cookie, v.id, { version: 0, status: ASSIGNED });
    expect((await columnIds(ASSIGNED))[0]).toBe(v.id);
    void a;
  });
});

describe("tasks TC-048..TC-050: hết khe, chèn lặp, biên INT", () => {
  it("tasks TC-048: hết khe → đánh lại cả cột, version các thẻ khác không đổi", async () => {
    const A = await g(0);
    const B = await g(1);
    const C = await g(2, { version: 7 });
    const X = await l(0);
    expect(
      (await MV(w.QL.cookie, X.id, { version: 0, status: ASSIGNED, afterId: A.id })).status,
    ).toBe(200);
    expect(await columnIds(ASSIGNED)).toEqual([A.id, X.id, B.id, C.id]);
    expect(await taskRow(A.id)).toMatchObject({ position: 0, version: 0 });
    expect(await taskRow(B.id)).toMatchObject({ position: 1024, version: 0 });
    expect(await taskRow(C.id)).toMatchObject({ position: 2048, version: 7 });
    expect((await taskRow(X.id))!.position).toBe(512);
  });

  it("tasks TC-049: chèn 11 lần cùng khe – thứ tự đúng, không trùng vị trí", async () => {
    const A = await g(0);
    const B = await g(1024);
    const moved: number[] = [];
    for (let i = 0; i < 11; i++) {
      const t = await l(i);
      const res = await MV(w.QL.cookie, t.id, { version: 0, status: ASSIGNED, afterId: A.id });
      expect(res.status).toBe(200);
      moved.push(t.id);
    }
    expect(await columnIds(ASSIGNED)).toEqual([A.id, ...moved.reverse(), B.id]);
    const positions = (await prisma.task.findMany({ where: { status: ASSIGNED } })).map(
      (t) => t.position,
    );
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("tasks TC-050: biên INT – không tràn số, đánh lại số rồi chèn", async () => {
    const low = await g(-2147483648 + 1024);
    const other = await l(0);
    expect(
      (await MV(w.QL.cookie, other.id, { version: 0, status: ASSIGNED, afterId: null })).status,
    ).toBe(200);
    expect(await columnIds(ASSIGNED)).toEqual([other.id, low.id]);
    const high = await l(2147483647 - 1024);
    const one = await g(7);
    expect(
      (await MV(w.QL.cookie, one.id, { version: 0, status: IN_PROGRESS, afterId: high.id })).status,
    ).toBe(200);
    expect(await columnIds(IN_PROGRESS)).toEqual([high.id, one.id]);
    const all = await prisma.task.findMany();
    for (const t of all) {
      expect(t.position).toBeGreaterThanOrEqual(-2147483648);
      expect(t.position).toBeLessThanOrEqual(2147483647);
    }
  });
});

describe("tasks TC-051..TC-053: thẻ mốc, cột Xong, rời Xong", () => {
  it("tasks TC-051: afterId không ở cột đích → đầu cột; afterId = chính nó → 400 (Q-QA-07)", async () => {
    const t9 = await l(0);
    const t10 = await l(1024);
    await prisma.task.update({ where: { id: t9.id }, data: { status: DONE, completedAt: N0 } });
    const nTask = await mkTask({ createdById: by() });
    for (const afterId of [t9.id, MISSING_ID, nTask.id]) {
      const t7 = await g(0);
      const res = await MV(w.QL.cookie, t7.id, { version: 0, status: IN_PROGRESS, afterId });
      expect(res.status).toBe(200);
      expect((await columnIds(IN_PROGRESS))[0]).toBe(t7.id);
    }
    const self = await g(0);
    const before = await taskRow(self.id);
    const res = await MV(w.QL.cookie, self.id, {
      version: 0,
      status: IN_PROGRESS,
      afterId: self.id,
    });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([
      { field: "afterId", message: "Không thể đặt công việc ngay sau chính nó" },
    ]);
    expect(await taskRow(self.id)).toEqual(before);
    void t10;
  });

  it("tasks TC-052: vào Xong luôn đầu (bỏ afterId); Xong → Xong không đổi gì (Q-QA-05)", async () => {
    const xs = [];
    for (let i = 1; i <= 5; i++) {
      xs.push(
        await mkTask({
          createdById: by(),
          assigneeId: nv1(),
          status: DONE,
          completedAt: plus(N0, -i * DAY),
        }),
      );
    }
    const t7 = await l(0, { version: 2 });
    const res = await MV(w.QL.cookie, t7.id, { version: 2, status: DONE, afterId: xs[2]!.id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: DONE,
      completedAt: N0.toISOString(),
      version: 3,
    });
    expect(allIds(await BL(w.QL.cookie), DONE)[0]).toBe(t7.id);
    const target = xs[3]!;
    const before = await taskRow(target.id);
    const noop = await MV(w.QL.cookie, target.id, {
      version: 99,
      status: DONE,
      afterId: xs[0]!.id,
    });
    expect(noop.status).toBe(200);
    expect(noop.body.data.version).toBe(0);
    expect(await taskRow(target.id)).toEqual(before);
  });

  it("tasks TC-053: rời Xong → xoá giờ xong, đầu cột; đủ 500 → 422, bảng không đổi", async () => {
    const x = await mkTask({ createdById: by(), assigneeId: nv1(), status: DONE });
    await l(0);
    const res = await MV(w.QL.cookie, x.id, { version: 0, status: IN_PROGRESS, afterId: null });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ completedAt: null, assignee: { id: nv1() } });
    expect((await columnIds(IN_PROGRESS))[0]).toBe(x.id);
    await mkTasks(
      Array.from({ length: 498 }, (_, i) => ({
        title: `Mở ${i}`,
        status: NEW,
        createdById: by(),
        position: i * 1024,
      })),
    );
    const x2 = await mkTask({ createdById: by(), assigneeId: nv1(), status: DONE });
    const snap = await boardSnapshot();
    const full = await MV(w.QL.cookie, x2.id, { version: 0, status: ASSIGNED, afterId: null });
    expect(full.status).toBe(422);
    expect(full.body.error.code).toBe("TASK_LIMIT_REACHED");
    expect(await boardSnapshot()).toEqual(snap);
  });
});

describe("tasks TC-054..TC-058: người làm, về Mới, 409, body sai", () => {
  it("tasks TC-054: rời Mới chưa có người làm", async () => {
    const t = await mkTask({ createdById: by(), courtId: w.A1.id });
    const before = await taskRow(t.id);
    for (const status of [ASSIGNED, IN_PROGRESS]) {
      const res = await MV(w.QL.cookie, t.id, { version: 0, status });
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual({
        code: "TASK_ASSIGNEE_REQUIRED",
        message: "Chọn người làm trước khi chuyển việc",
      });
    }
    expect(await taskRow(t.id)).toEqual(before);
    for (const p of [w.NV2, w.NV3]) {
      const res = await MV(w.QL.cookie, t.id, {
        version: 0,
        status: IN_PROGRESS,
        assigneeId: p.user.id,
      });
      expect(res.body.error.code).toBe("TASK_ASSIGNEE_INVALID");
    }
    const ok = await MV(w.QL.cookie, t.id, { version: 0, status: ASSIGNED, assigneeId: nv1() });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ status: ASSIGNED, assignee: { id: nv1() }, version: 1 });
    const t2 = await mkTask({ createdById: by(), courtId: w.A1.id });
    const done = await MV(w.QL.cookie, t2.id, { version: 0, status: DONE, assigneeId: nv1() });
    expect(done.body.data).toMatchObject({
      status: DONE,
      completedAt: N0.toISOString(),
      assignee: { id: nv1() },
    });
    expect(allIds(await BL(w.QL.cookie), DONE)[0]).toBe(t2.id);
  });

  it.each([[ASSIGNED], [IN_PROGRESS], [DONE]])(
    "tasks TC-055: %s → Mới bỏ người làm; kèm assigneeId → 400",
    async (status) => {
      await mkTask({ createdById: by(), position: 0 });
      const t = await mkTask({ createdById: by(), assigneeId: nv1(), status });
      const bad = await MV(w.QL.cookie, t.id, { version: 0, status: NEW, assigneeId: nv1() });
      expect(bad.status).toBe(400);
      expect(detailsOf(bad)).toEqual([
        { field: "assigneeId", message: "Việc ở Mới không có người làm" },
      ]);
      const res = await MV(w.QL.cookie, t.id, { version: 0, status: NEW, afterId: null });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: NEW,
        assignee: null,
        completedAt: null,
        version: 1,
      });
      expect((await columnIds(NEW))[0]).toBe(t.id);
    },
  );

  it("tasks TC-056: đã có người làm mà gửi người khác → 400; trùng → 200", async () => {
    const t = await g(0);
    const before = await taskRow(t.id);
    const res = await MV(w.QL.cookie, t.id, {
      version: 0,
      status: IN_PROGRESS,
      assigneeId: w.NV4.user.id,
    });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([
      { field: "assigneeId", message: "Dùng ô Người làm để đổi người" },
    ]);
    expect(await taskRow(t.id)).toEqual(before);
    expect(
      (await MV(w.QL.cookie, t.id, { version: 0, status: IN_PROGRESS, assigneeId: nv1() })).status,
    ).toBe(200);
  });

  it("tasks TC-057: khác cột version cũ → 409; đã xoá → 404 (ưu tiên hơn 409)", async () => {
    const t = await g(0, { version: 3 });
    const snap = await boardSnapshot();
    const res = await MV(w.QL.cookie, t.id, { version: 2, status: IN_PROGRESS });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("TASK_CHANGED");
    expect(await boardSnapshot()).toEqual(snap);
    await prisma.task.delete({ where: { id: t.id } });
    expect((await MV(w.QL.cookie, t.id, { version: 3, status: IN_PROGRESS })).status).toBe(404);
    expect((await MV(w.QL.cookie, t.id, { version: 1, status: NEW })).body.error.code).toBe(
      "TASK_NOT_FOUND",
    );
  });

  it.each([
    [{ version: 0, status: "abc" }, "status"],
    [{ version: 0, status: "done" }, "status"],
    [{ version: 0 }, "status"],
    [{ status: "DONE" }, "version"],
    [{ version: "3", status: "DONE" }, "version"],
    [{ version: 0, status: "DONE", afterId: 0 }, "afterId"],
    [{ version: 0, status: "DONE", afterId: "5" }, "afterId"],
    [{ version: 0, status: "DONE", afterId: 1.5 }, "afterId"],
    [{ version: 0, status: "DONE", position: 0 }, ""],
    [{ version: 0, status: "DONE", completedAt: null }, ""],
    [{ version: 0, status: "DONE", title: "Abc" }, ""],
  ])("tasks TC-058: %j → 400 field %s", async (body, field) => {
    const t = await g(0);
    const snap = await boardSnapshot();
    const res = await MV(w.QL.cookie, t.id, body);
    expect(res.status).toBe(400);
    expect(detailsOf(res).map((d) => d.field)).toContain(field);
    expect(await boardSnapshot()).toEqual(snap);
  });
});

// TC-059 (tích hợp): 200 thao tác ngẫu nhiên qua API với 30 việc, kiểm bất biến sau mỗi bước
describe("tasks TC-059: bất biến qua chuỗi thao tác ngẫu nhiên (API)", () => {
  it("NEW ⇔ không người làm, DONE ⇔ completed_at, không trùng vị trí, không mất thẻ, version không giảm", async () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % n;
    };
    for (let i = 0; i < 30; i++) {
      const res = await CR(w.QL.cookie, {
        title: `Ngẫu nhiên ${i}`,
        ...(rand(2) ? { assigneeId: rand(2) ? nv1() : w.NV4.user.id } : {}),
      });
      expect(res.status).toBe(201);
    }
    let expected = 30;
    const statuses = [NEW, ASSIGNED, IN_PROGRESS, DONE];
    const versions = new Map<number, number>();
    for (let step = 0; step < 200; step++) {
      const rows = await prisma.task.findMany({ orderBy: { id: "asc" } });
      const t = rows[rand(rows.length)]!;
      const op = rand(10);
      let res;
      if (op < 6) {
        const status = statuses[rand(4)]!;
        const col = rows.filter((r) => r.status === status && r.id !== t.id);
        const afterId = col.length && rand(3) ? col[rand(col.length)]!.id : null;
        const needs = status !== NEW && t.assigneeId === null;
        res = await MV(w.QL.cookie, t.id, {
          version: t.version,
          status,
          afterId,
          ...(needs ? { assigneeId: rand(2) ? nv1() : w.NV4.user.id } : {}),
        });
      } else if (op < 8) {
        res = await UP(w.QL.cookie, t.id, {
          version: t.version,
          assigneeId: [null, nv1(), w.NV4.user.id][rand(3)],
        });
      } else if (op < 9 && t.assigneeId !== null) {
        const who = t.assigneeId === nv1() ? w.NV1.cookie : w.NV4.cookie;
        res = await TR(who, t.id, { version: t.version, status: statuses[1 + rand(3)] });
      } else if (rows.length <= 15) {
        res = await CR(w.QL.cookie, { title: `Thêm ${step}` });
        if (res.status === 201) expected++;
      } else {
        res = await DL(w.QL.cookie, t.id, { version: t.version });
        if (res.status === 204) {
          expected--;
          versions.delete(t.id);
        }
      }
      expect(res.status).toBeLessThan(500);
      const after = await prisma.task.findMany();
      expect(after).toHaveLength(expected);
      for (const r of after) {
        expect(r.status === NEW).toBe(r.assigneeId === null);
        expect(r.status === DONE).toBe(r.completedAt !== null);
        expect(r.version).toBeGreaterThanOrEqual(versions.get(r.id) ?? 0);
        versions.set(r.id, r.version);
      }
      for (const status of [NEW, ASSIGNED, IN_PROGRESS]) {
        const ps = after.filter((r) => r.status === status).map((r) => r.position);
        expect(new Set(ps).size).toBe(ps.length);
      }
    }
  }, 60_000);
});

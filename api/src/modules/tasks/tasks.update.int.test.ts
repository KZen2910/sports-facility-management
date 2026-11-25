import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  DAY,
  HOUR,
  MINUTE,
  MISSING_ID,
  MY,
  N0,
  type TasksWorld,
  TR,
  UP,
  cleanupTasksWorld,
  detailsOf,
  mkTask,
  mkTasks,
  plus,
  taskRow,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks sửa / giao / đổi / bỏ người làm (test-cases mục 3): TC-030..TC-042.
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
const INVALID = {
  code: "TASK_ASSIGNEE_INVALID",
  message: "Nhân viên không hợp lệ hoặc không làm ở cụm sân này",
};

describe("tasks TC-030: sửa nội dung", () => {
  it("version +1, giữ cột / vị trí / người làm / giờ xong; việc Xong vẫn sửa được", async () => {
    const t = await mkTask({
      createdById: by(),
      assigneeId: w.NV1.user.id,
      status: IN_PROGRESS,
      version: 3,
      position: 512,
    });
    const res = await UP(w.QL.cookie, t.id, {
      version: 3,
      title: "Thay lưới sân 2 (gấp)",
      description: "Mang lưới\nmới",
    });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data).toMatchObject({
      version: 4,
      status: IN_PROGRESS,
      title: "Thay lưới sân 2 (gấp)",
      description: "Mang lưới\nmới",
    });
    expect(await taskRow(t.id)).toMatchObject({
      position: 512,
      assigneeId: w.NV1.user.id,
      status: IN_PROGRESS,
    });
    const done = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, status: DONE });
    const before = await taskRow(done.id);
    const r2 = await UP(w.QL.cookie, done.id, { version: 0, title: "Đã sửa" });
    expect(r2.status).toBe(200);
    expect(r2.body.data).toMatchObject({
      status: DONE,
      completedAt: before!.completedAt!.toISOString(),
      version: 1,
    });
  });
});

describe("tasks TC-031..TC-034: giao, đổi, bỏ người làm", () => {
  it("tasks TC-031: giao việc ở Mới → đầu Đã giao; nhân viên thấy", async () => {
    await mkTask({ createdById: by(), assigneeId: w.NV4.user.id, position: 0 });
    const t = await mkTask({ createdById: by(), courtId: w.A1.id });
    const res = await UP(w.QL.cookie, t.id, { version: 0, assigneeId: w.NV1.user.id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: ASSIGNED,
      version: 1,
      assignee: { id: w.NV1.user.id },
    });
    expect((await taskRow(t.id))!.position).toBe(-1024);
    const my = await MY(w.NV1.cookie);
    expect(my.body.data.ASSIGNED.map((x: { id: number }) => x.id)).toEqual([t.id]);
  });

  it.each([[IN_PROGRESS], [DONE]])(
    "tasks TC-032: đổi người khi đang %s → đầu Đã giao, xoá giờ xong",
    async (status) => {
      await mkTask({ createdById: by(), assigneeId: w.NV4.user.id, position: 0 });
      const t = await mkTask({
        createdById: by(),
        courtId: w.A1.id,
        assigneeId: w.NV1.user.id,
        status,
        version: 2,
      });
      const res = await UP(w.QL.cookie, t.id, { version: 2, assigneeId: w.NV4.user.id });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: ASSIGNED,
        completedAt: null,
        version: 3,
        assignee: { id: w.NV4.user.id },
      });
      expect((await taskRow(t.id))!.position).toBe(-1024);
      expect((await MY(w.NV1.cookie)).body.data).toEqual({
        ASSIGNED: [],
        IN_PROGRESS: [],
        DONE: [],
        doneTotal: 0,
        doneLimit: 50,
      });
      expect(
        (await MY(w.NV4.cookie)).body.data.ASSIGNED.map((x: { id: number }) => x.id),
      ).toContain(t.id);
      const tr = await TR(w.NV1.cookie, t.id, { version: 3, status: IN_PROGRESS });
      expect(tr.status).toBe(404);
    },
  );

  it.each([[ASSIGNED], [IN_PROGRESS], [DONE]])(
    "tasks TC-033: bỏ người làm khi %s → đầu Mới",
    async (status) => {
      await mkTask({ createdById: by(), position: 0 });
      const t = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, status });
      const res = await UP(w.QL.cookie, t.id, { version: 0, assigneeId: null });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ status: NEW, assignee: null, completedAt: null });
      expect(await taskRow(t.id)).toMatchObject({
        position: -1024,
        assigneeId: null,
        completedAt: null,
        status: NEW,
      });
    },
  );

  it("tasks TC-034: A → A / không gửi người làm → giữ cột, vị trí; không kiểm lại (Q-QA-03)", async () => {
    const t = await mkTask({
      createdById: by(),
      courtId: w.A1.id,
      assigneeId: w.NV4.user.id,
      status: IN_PROGRESS,
      position: 777,
    });
    const ok = async (body: Record<string, unknown>) => {
      const cur = await taskRow(t.id);
      const res = await UP(w.QL.cookie, t.id, { version: cur!.version, ...body });
      expect(res.status).toBe(200);
      expect(await taskRow(t.id)).toMatchObject({
        status: IN_PROGRESS,
        position: 777,
        assigneeId: w.NV4.user.id,
      });
    };
    await ok({ title: "Sửa 1" });
    await ok({ title: "Sửa 2", assigneeId: w.NV4.user.id });
    await prisma.user.update({ where: { id: w.NV4.user.id }, data: { isActive: false } });
    try {
      await ok({ title: "Sửa 3", assigneeId: w.NV4.user.id });
    } finally {
      await prisma.user.update({ where: { id: w.NV4.user.id }, data: { isActive: true } });
    }
    await prisma.staffVenue.delete({
      where: { userId_venueId: { userId: w.NV4.user.id, venueId: w.A.id } },
    });
    try {
      await ok({ title: "Sửa 4", assigneeId: w.NV4.user.id });
    } finally {
      await prisma.staffVenue.create({ data: { userId: w.NV4.user.id, venueId: w.A.id } });
    }
  });
});

describe("tasks TC-035, TC-036: đổi gắn kèm (TL-6)", () => {
  it("tasks TC-035: kiểm lại người làm với cụm mới", async () => {
    const mk = (assigneeId: number) =>
      mkTask({ createdById: by(), courtId: w.A1.id, assigneeId, position: 100 });
    // (a) giữ NV1 sang B1 → 422, việc không đổi
    const a = await mk(w.NV1.user.id);
    const before = await taskRow(a.id);
    const ra = await UP(w.QL.cookie, a.id, { version: 0, courtId: w.B1.id });
    expect(ra.status).toBe(422);
    expect(ra.body.error).toEqual(INVALID);
    expect(await taskRow(a.id)).toEqual(before);
    // (b) đổi người cùng lúc → 200, đầu G
    const rb = await UP(w.QL.cookie, a.id, {
      version: 0,
      courtId: w.B1.id,
      assigneeId: w.NV2.user.id,
    });
    expect(rb.status).toBe(200);
    expect((await taskRow(a.id))!.position).toBeLessThan(100);
    // (c) NV4 (A + B) → giữ, giữ vị trí
    const c = await mk(w.NV4.user.id);
    expect((await UP(w.QL.cookie, c.id, { version: 0, courtId: w.B1.id })).status).toBe(200);
    expect((await taskRow(c.id))!.position).toBe(100);
    // (d) đơn cụm X giữ NV1 → 422
    const d = await mk(w.NV1.user.id);
    expect((await UP(w.QL.cookie, d.id, { version: 0, bookingId: w.DX.id })).status).toBe(422);
    // (e) bỏ gắn giữ NV1 → 200
    expect((await UP(w.QL.cookie, d.id, { version: 0, courtId: null })).status).toBe(200);
    // (f) NV3 đã ngừng, đổi sang sân khác → 422
    const f = await mk(w.NV3.user.id);
    expect((await UP(w.QL.cookie, f.id, { version: 0, courtId: w.A2.id })).body.error).toEqual(
      INVALID,
    );
    // (g) NV3 đã ngừng, BỎ gắn kèm → 200, giữ NV3 (gợi ý review 2: bỏ gắn không kiểm người làm)
    const rg = await UP(w.QL.cookie, f.id, { version: 0, courtId: null });
    expect(rg.status).toBe(200);
    expect(rg.body.data.attachment).toBeNull();
    expect(rg.body.data.assignee).toMatchObject({ id: w.NV3.user.id, isActive: false });
    // (h) bỏ gắn kèm của việc gắn đơn, NV3 ngừng → 200
    const h = await mkTask({
      createdById: by(),
      bookingId: w.DA.id,
      assigneeId: w.NV3.user.id,
      status: TaskStatus.ASSIGNED,
    });
    expect((await UP(w.QL.cookie, h.id, { version: 0, bookingId: null })).status).toBe(200);
  });

  it("tasks TC-036: ngữ nghĩa gắn kèm khi sửa", async () => {
    const t = await mkTask({ createdById: by(), courtId: w.A1.id });
    const r1 = await UP(w.QL.cookie, t.id, { version: 0, bookingId: w.DA.id });
    expect(r1.status).toBe(200);
    expect(await taskRow(t.id)).toMatchObject({ courtId: null, bookingId: w.DA.id });
    const r2 = await UP(w.QL.cookie, t.id, { version: 1, courtId: w.A2.id });
    expect(r2.status).toBe(200);
    expect(await taskRow(t.id)).toMatchObject({ courtId: w.A2.id, bookingId: null });
    const r3 = await UP(w.QL.cookie, t.id, { version: 2, title: "Giữ gắn kèm" });
    expect(await taskRow(t.id)).toMatchObject({ courtId: w.A2.id, bookingId: null });
    expect(r3.body.data.attachment.court.id).toBe(w.A2.id);
    await UP(w.QL.cookie, t.id, { version: 3, courtId: null });
    expect(await taskRow(t.id)).toMatchObject({ courtId: null, bookingId: null });
    const both = await UP(w.QL.cookie, t.id, { version: 4, courtId: w.A1.id, bookingId: w.DA.id });
    expect(both.status).toBe(400);
    expect(detailsOf(both)).toEqual([
      { field: "bookingId", message: "Chỉ gắn một sân hoặc một đơn" },
    ]);
    const bad = await UP(w.QL.cookie, t.id, { version: 4, bookingId: w.DC.id });
    expect(bad.body.error.code).toBe("TASK_BOOKING_CANCELLED");
    const badCourt = await UP(w.QL.cookie, t.id, { version: 4, courtId: w.A3.id });
    expect(badCourt.body.error.code).toBe("TASK_COURT_INACTIVE");
  });
});

describe("tasks TC-037, TC-038, TC-040: hạn, body sai, strict", () => {
  it("tasks TC-037: gửi lại hạn cũ không kiểm; hạn mới sai → 400", async () => {
    const old = plus(N0, -HOUR);
    const t = await mkTask({ createdById: by(), dueAt: old });
    expect(
      (await UP(w.QL.cookie, t.id, { version: 0, title: "Abc", dueAt: old.toISOString() })).status,
    ).toBe(200);
    const vnOld = "2026-11-24T08:00:00+07:00";
    expect((await UP(w.QL.cookie, t.id, { version: 1, title: "Abd", dueAt: vnOld })).status).toBe(
      200,
    );
    expect((await UP(w.QL.cookie, t.id, { version: 2, title: "Abe" })).body.data.dueAt).toBe(
      old.toISOString(),
    );
    const before = await taskRow(t.id);
    for (const [dueAt, message] of [
      [plus(N0, -15 * MINUTE).toISOString(), "Hạn phải sau thời điểm hiện tại"],
      [plus(N0, 91 * DAY).toISOString(), "Hạn không được xa quá 90 ngày"],
    ] as const) {
      const res = await UP(w.QL.cookie, t.id, { version: 3, dueAt });
      expect(res.status).toBe(400);
      expect(detailsOf(res)).toEqual([{ field: "dueAt", message }]);
    }
    expect(await taskRow(t.id)).toEqual(before);
    expect(
      (await UP(w.QL.cookie, t.id, { version: 3, dueAt: plus(N0, 30 * MINUTE).toISOString() }))
        .status,
    ).toBe(200);
    expect((await UP(w.QL.cookie, t.id, { version: 4, dueAt: null })).body.data.dueAt).toBeNull();
  });

  it("tasks TC-038: body sai → 400", async () => {
    const t = await mkTask({ createdById: by(), version: 3 });
    const before = await taskRow(t.id);
    const r0 = await UP(w.QL.cookie, t.id, { version: 3 });
    expect(r0.status).toBe(400);
    expect(detailsOf(r0)).toEqual([{ field: "", message: "Không có thay đổi" }]);
    for (const body of [
      {},
      { title: "Abc" },
      { version: "3", title: "Abc" },
      { version: -1, title: "Abc" },
      { version: 1.5, title: "Abc" },
      { version: 2147483648, title: "Abc" },
    ]) {
      const res = await UP(w.QL.cookie, t.id, body);
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.field)).toContain("version");
    }
    expect((await UP(w.QL.cookie, "abc", { version: 3, title: "Abc" })).status).toBe(400);
    expect((await UP(w.QL.cookie, 0, { version: 3, title: "Abc" })).status).toBe(400);
    expect(await taskRow(t.id)).toEqual(before);
  });

  it.each([
    { status: "DONE" },
    { position: 0 },
    { createdById: 1 },
    { completedAt: null },
    { assignee: { id: 1 } },
  ])("tasks TC-040: %j → 400 trường không được phép", async (extra) => {
    const t = await mkTask({ createdById: by() });
    const res = await UP(w.QL.cookie, t.id, { version: 0, title: "Abc", ...extra });
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toEqual([{ field: "", message: "Dữ liệu có trường không được phép" }]);
  });
});

describe("tasks TC-039, TC-041, TC-042: 409, 404, người làm sai, giới hạn", () => {
  it("tasks TC-039: version khác → 409; không tồn tại / đã xoá → 404 (ưu tiên hơn 409, 422)", async () => {
    const t = await mkTask({ createdById: by(), version: 3 });
    const before = await taskRow(t.id);
    for (const version of [2, 4]) {
      const res = await UP(w.QL.cookie, t.id, { version, title: "Abc" });
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({
        code: "TASK_CHANGED",
        message: "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.",
      });
    }
    expect(await taskRow(t.id)).toEqual(before);
    await prisma.task.delete({ where: { id: t.id } });
    const gone = await UP(w.QL.cookie, t.id, { version: 3, title: "Abc" });
    const missing = await UP(w.QL.cookie, MISSING_ID, { version: 0, title: "Abc" });
    const goneBad = await UP(w.QL.cookie, t.id, { version: 1, assigneeId: w.KA.user.id });
    for (const r of [gone, missing, goneBad]) {
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("TASK_NOT_FOUND");
    }
  });

  it("tasks TC-041: giao người sai → 422, việc không đổi", async () => {
    const t = await mkTask({ createdById: by(), courtId: w.A1.id });
    const before = await taskRow(t.id);
    for (const p of [w.NV3, w.KA, w.QL, w.NV2]) {
      const res = await UP(w.QL.cookie, t.id, { version: 0, assigneeId: p.user.id });
      expect(res.status).toBe(422);
      expect(res.body.error).toEqual(INVALID);
    }
    expect(
      (await UP(w.QL.cookie, t.id, { version: 0, assigneeId: MISSING_ID })).body.error,
    ).toEqual(INVALID);
    expect(await taskRow(t.id)).toEqual(before);
    const l = await mkTask({
      createdById: by(),
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      status: IN_PROGRESS,
      version: 2,
    });
    const lb = await taskRow(l.id);
    expect((await UP(w.QL.cookie, l.id, { version: 2, assigneeId: w.NV2.user.id })).status).toBe(
      422,
    );
    expect(await taskRow(l.id)).toEqual(lb);
  });

  it("tasks TC-042: đủ 500 việc chưa Xong – đổi / bỏ người việc Xong → 422, sửa tiêu đề → 200 (Q-QA-04)", async () => {
    await mkTasks(
      Array.from({ length: 500 }, (_, i) => ({
        title: `Mở ${i}`,
        status: NEW,
        createdById: by(),
        position: i * 1024,
      })),
    );
    const x = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, status: DONE });
    const before = await taskRow(x.id);
    for (const assigneeId of [w.NV4.user.id, null]) {
      const res = await UP(w.QL.cookie, x.id, { version: 0, assigneeId });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("TASK_LIMIT_REACHED");
    }
    expect(await taskRow(x.id)).toEqual(before);
    expect((await UP(w.QL.cookie, x.id, { version: 0, title: "Vẫn Xong" })).status).toBe(200);
  });
});

describe("tasks TC-196: PATCH không có thay đổi thật (gợi ý review 3)", () => {
  it("gửi lại đúng giá trị đang lưu → 200 việc hiện tại, không ghi, không tăng version", async () => {
    const due = plus(N0, 2 * HOUR);
    const t = await mkTask({
      createdById: by(),
      title: "Thay lưới sân 2",
      description: "Dòng 1\nDòng 2",
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      dueAt: due,
      version: 4,
      position: 512,
    });
    const before = await taskRow(t.id);
    const same = await UP(w.QL.cookie, t.id, {
      version: 4,
      // Khoảng trắng thừa / CRLF được schema chuẩn hoá về đúng giá trị đang lưu
      title: "  Thay   lưới sân 2 ",
      description: "Dòng 1\r\nDòng 2",
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      dueAt: "2026-11-24T11:00:00+07:00",
    });
    expect(same.status).toBe(200);
    expect(same.body.data).toMatchObject({ id: t.id, version: 4, title: "Thay lưới sân 2" });
    expect(await taskRow(t.id)).toEqual(before);
    // version cũ vẫn 409 (kiểm trước khi so thay đổi)
    expect((await UP(w.QL.cookie, t.id, { version: 3, title: "Thay lưới sân 2" })).status).toBe(
      409,
    );
    // Một trường đổi thật → ghi, version +1
    const changed = await UP(w.QL.cookie, t.id, { version: 4, title: "Thay lưới sân 3" });
    expect(changed.body.data.version).toBe(5);
  });

  it("việc Xong khi đủ 500 việc chưa Xong: gửi lại đúng người làm → 200, không 422", async () => {
    await mkTasks(
      Array.from({ length: 500 }, (_, i) => ({
        title: `Mở ${i}`,
        status: NEW,
        createdById: by(),
        position: i * 1024,
      })),
    );
    const x = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, status: DONE });
    const before = await taskRow(x.id);
    const res = await UP(w.QL.cookie, x.id, { version: 0, assigneeId: w.NV1.user.id });
    expect(res.status).toBe(200);
    expect(res.body.data.version).toBe(0);
    expect(await taskRow(x.id)).toEqual(before);
  });
});

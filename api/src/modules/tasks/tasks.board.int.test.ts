import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  BL,
  DAY,
  DT,
  HOUR,
  MISSING_ID,
  N0,
  BOARD_TASK_KEYS,
  TASK_VIEW_KEYS,
  type TasksWorld,
  allIds,
  cleanupTasksWorld,
  mkTask,
  mkTasks,
  plus,
  tasksWorld,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks bảng Quản lý (test-cases mục 1): TC-001..TC-012, TC-104.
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

describe("tasks TC-001, TC-003, TC-010: 4 cột, thứ tự, số đếm", () => {
  it("tasks TC-001: 4 cột theo thứ tự đã lưu, Xong theo giờ xong mới nhất, counts, no-store", async () => {
    const n = [
      await mkTask({ createdById: by(), position: 1024 }),
      await mkTask({ createdById: by(), position: -1024 }),
      await mkTask({ createdById: by(), position: 0 }),
    ];
    const g = [
      await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, position: 5 }),
      await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, position: 1 }),
    ];
    const l = [
      await mkTask({
        createdById: by(),
        assigneeId: w.NV1.user.id,
        status: IN_PROGRESS,
        position: 0,
      }),
      await mkTask({
        createdById: by(),
        assigneeId: w.NV1.user.id,
        status: IN_PROGRESS,
        position: -9,
      }),
    ];
    const x = [
      await mkTask({
        createdById: by(),
        assigneeId: w.NV1.user.id,
        status: DONE,
        completedAt: plus(N0, -3 * HOUR),
      }),
      await mkTask({
        createdById: by(),
        assigneeId: w.NV1.user.id,
        status: DONE,
        completedAt: plus(N0, -HOUR),
      }),
      await mkTask({
        createdById: by(),
        assigneeId: w.NV1.user.id,
        status: DONE,
        completedAt: plus(N0, -2 * HOUR),
      }),
    ];
    const res = await BL(w.QL.cookie);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(res.body.data.columns)).toEqual([NEW, ASSIGNED, IN_PROGRESS, DONE]);
    expect(allIds(res, NEW)).toEqual([n[1]!.id, n[2]!.id, n[0]!.id]);
    expect(allIds(res, ASSIGNED)).toEqual([g[1]!.id, g[0]!.id]);
    expect(allIds(res, IN_PROGRESS)).toEqual([l[1]!.id, l[0]!.id]);
    expect(allIds(res, DONE)).toEqual([x[1]!.id, x[2]!.id, x[0]!.id]);
    expect(res.body.data.counts).toEqual({ NEW: 3, ASSIGNED: 2, IN_PROGRESS: 2, DONE: 3 });
    expect(res.body.data).toMatchObject({ openTotal: 7, openLimit: 500, doneLimit: 20 });
    expect(res.body.meta).toEqual({ serverTime: N0.toISOString() });
  });

  it("tasks TC-003: cùng position → id ASC; Xong cùng completed_at → id DESC", async () => {
    const same = [];
    for (let i = 0; i < 3; i++) {
      same.push(await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, position: 0 }));
    }
    const first = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, position: -1 });
    const x1 = await mkTask({
      createdById: by(),
      assigneeId: w.NV1.user.id,
      status: DONE,
      completedAt: N0,
    });
    const x2 = await mkTask({
      createdById: by(),
      assigneeId: w.NV1.user.id,
      status: DONE,
      completedAt: N0,
    });
    const res = await BL(w.QL.cookie);
    expect(allIds(res, ASSIGNED)).toEqual([first.id, ...same.map((t) => t.id)]);
    expect(allIds(res, DONE)).toEqual([x2.id, x1.id]);
  });

  it("tasks TC-010: không có việc → 4 mảng rỗng, counts 0", async () => {
    const res = await BL(w.QL.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      columns: { NEW: [], ASSIGNED: [], IN_PROGRESS: [], DONE: [] },
      counts: { NEW: 0, ASSIGNED: 0, IN_PROGRESS: 0, DONE: 0 },
      openTotal: 0,
      openLimit: 500,
      doneLimit: 20,
    });
  });
});

describe("tasks TC-002: dạng TaskView, không lộ dữ liệu", () => {
  it("gắn sân / gắn đơn / không gắn; không position, liên hệ khách, email người làm", async () => {
    const tc = await mkTask({
      createdById: by(),
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      dueAt: plus(N0, DAY),
    });
    const tb = await mkTask({ createdById: by(), bookingId: w.DA.id });
    const tn = await mkTask({ createdById: by() });
    const res = await BL(w.QL.cookie);
    const all = [...res.body.data.columns.NEW, ...res.body.data.columns.ASSIGNED] as Array<
      Record<string, unknown>
    >;
    // Thẻ bảng không có mô tả (L-5)
    for (const item of all) expect(Object.keys(item).sort()).toEqual(BOARD_TASK_KEYS);
    const find = (id: number) => all.find((t) => t["id"] === id)!;
    expect(find(tc.id)).toMatchObject({
      createdBy: { id: w.QL.user.id, name: "Quản lý QA" },
      assignee: { id: w.NV1.user.id, name: "Trần Văn Bình", isActive: true },
      attachment: {
        type: "COURT",
        court: { id: w.A1.id, name: "Sân 1", isActive: true },
        venue: { id: w.A.id, name: w.A.name, isActive: true },
      },
      dueAt: plus(N0, DAY).toISOString(),
    });
    expect(find(tb.id)["attachment"]).toEqual({
      type: "BOOKING",
      booking: {
        id: w.DA.id,
        startAt: w.DA.startAt.toISOString(),
        endAt: w.DA.endAt.toISOString(),
        cancelled: false,
      },
      court: { id: w.A1.id, name: "Sân 1", isActive: true },
      venue: { id: w.A.id, name: w.A.name, isActive: true },
    });
    expect(find(tn.id)["attachment"]).toBeNull();
    const json = JSON.stringify(res.body);
    expect(json).not.toMatch(/"position"|passwordHash|"userId"|"email"|"phone"/);
    expect(json).not.toContain(w.KA.user.email);
    expect(json).not.toContain("Nguyễn Khách An");
    expect(json).not.toContain("0901234567");
    expect(json).not.toContain("0912345678");
  });
});

describe("tasks TC-004..TC-008, TC-104: bộ lọc", () => {
  it("tasks TC-004: lọc cụm (sân / đơn), none, cụm không tồn tại; openTotal không lọc", async () => {
    const a1 = await mkTask({ createdById: by(), courtId: w.A1.id });
    const da = await mkTask({ createdById: by(), bookingId: w.DA.id });
    await mkTask({ createdById: by(), courtId: w.B1.id });
    const dx = await mkTask({ createdById: by(), bookingId: w.DX.id });
    const none = await mkTask({ createdById: by() });
    const ids = async (q: Record<string, unknown>) => {
      const res = await BL(w.QL.cookie, q);
      expect(res.status).toBe(200);
      expect(res.body.data.openTotal).toBe(5);
      return allIds(res, NEW).sort((a, b) => a - b);
    };
    expect(await ids({ venueId: w.A.id })).toEqual([a1.id, da.id].sort((a, b) => a - b));
    expect(await ids({ venueId: w.X.id })).toEqual([dx.id]);
    expect(await ids({ venueId: "none" })).toEqual([none.id]);
    expect(await ids({ venueId: MISSING_ID })).toEqual([]);
  });

  it("tasks TC-005, TC-011: lọc người làm (NV1, unassigned, inactive, khách)", async () => {
    const t1 = await mkTask({ createdById: by(), assigneeId: w.NV1.user.id, status: IN_PROGRESS });
    await mkTask({ createdById: by(), assigneeId: w.NV2.user.id });
    const t3 = await mkTask({ createdById: by(), assigneeId: w.NV3.user.id, status: IN_PROGRESS });
    const tn = await mkTask({ createdById: by() });
    const res1 = await BL(w.QL.cookie, { assigneeId: w.NV1.user.id });
    expect(allIds(res1, IN_PROGRESS)).toEqual([t1.id]);
    expect(res1.body.data.counts).toEqual({ NEW: 0, ASSIGNED: 0, IN_PROGRESS: 1, DONE: 0 });
    const un = await BL(w.QL.cookie, { assigneeId: "unassigned" });
    expect(allIds(un, NEW)).toEqual([tn.id]);
    expect(un.body.data.counts).toEqual({ NEW: 1, ASSIGNED: 0, IN_PROGRESS: 0, DONE: 0 });
    const inactive = await BL(w.QL.cookie, { assigneeId: "inactive" });
    expect(allIds(inactive, IN_PROGRESS)).toEqual([t3.id]);
    expect(inactive.body.data.columns.IN_PROGRESS[0].assignee.isActive).toBe(false);
    const ka = await BL(w.QL.cookie, { assigneeId: w.KA.user.id });
    expect(ka.status).toBe(200);
    expect(ka.body.data.counts).toEqual({ NEW: 0, ASSIGNED: 0, IN_PROGRESS: 0, DONE: 0 });
  });

  it.each([["UTC"], ["America/New_York"]])(
    "tasks TC-006: lọc hạn với biên thời gian (TZ=%s, Q-QA-08)",
    async (tz) => {
      const old = process.env["TZ"];
      process.env["TZ"] = tz;
      try {
        const g = (dueAt: Date | null) =>
          mkTask({ createdById: by(), assigneeId: w.NV1.user.id, dueAt });
        const before = await g(plus(N0, -1));
        const atN0 = await g(N0);
        const doneEarlier = await mkTask({
          createdById: by(),
          assigneeId: w.NV1.user.id,
          status: DONE,
          dueAt: plus(N0, -HOUR),
        });
        const after = await g(plus(N0, 1));
        const endToday = await g(new Date("2026-11-24T16:59:59.999Z"));
        const tomorrow = await g(new Date("2026-11-24T17:00:00.000Z"));
        const startToday = await g(new Date("2026-11-23T17:00:00.000Z"));
        const in7 = await g(plus(N0, 7 * DAY));
        const in7plus = await g(plus(N0, 7 * DAY + 1));
        const none = await g(null);
        const ids = async (due: string) => {
          const res = await BL(w.QL.cookie, { due });
          return [...allIds(res, ASSIGNED), ...allIds(res, DONE)].sort((a, b) => a - b);
        };
        const sorted = (xs: Array<{ id: number }>) => xs.map((x) => x.id).sort((a, b) => a - b);
        expect(await ids("overdue")).toEqual(sorted([before, startToday]));
        expect(await ids("today")).toEqual(
          sorted([before, atN0, doneEarlier, after, endToday, startToday]),
        );
        expect(await ids("next7")).toEqual(sorted([atN0, after, endToday, tomorrow, in7]));
        expect(await ids("none")).toEqual([none.id]);
        void in7plus;
      } finally {
        if (old === undefined) delete process.env["TZ"];
        else process.env["TZ"] = old;
      }
    },
  );

  it("tasks TC-007: kết hợp AND; bỏ từng điều kiện mở rộng đúng", async () => {
    const match = await mkTask({
      createdById: by(),
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      dueAt: plus(N0, -HOUR),
    });
    const otherVenue = await mkTask({
      createdById: by(),
      courtId: w.B1.id,
      assigneeId: w.NV1.user.id,
      dueAt: plus(N0, -HOUR),
    });
    const otherPerson = await mkTask({
      createdById: by(),
      courtId: w.A2.id,
      assigneeId: w.NV4.user.id,
      dueAt: plus(N0, -HOUR),
    });
    const notOverdue = await mkTask({
      createdById: by(),
      courtId: w.A1.id,
      assigneeId: w.NV1.user.id,
      dueAt: plus(N0, HOUR),
    });
    const full = { venueId: w.A.id, assigneeId: w.NV1.user.id, due: "overdue" };
    const ids = async (q: Record<string, unknown>) =>
      allIds(await BL(w.QL.cookie, q), ASSIGNED).sort((a, b) => a - b);
    const s = (...xs: Array<{ id: number }>) => xs.map((x) => x.id).sort((a, b) => a - b);
    expect(await ids(full)).toEqual([match.id]);
    const { venueId: _v, ...noVenue } = full;
    const { assigneeId: _a, ...noAssignee } = full;
    const { due: _d, ...noDue } = full;
    expect(await ids(noVenue)).toEqual(s(match, otherVenue));
    expect(await ids(noAssignee)).toEqual(s(match, otherPerson));
    expect(await ids(noDue)).toEqual(s(match, notOverdue));
    const res = await BL(w.QL.cookie, full);
    expect(res.body.data.counts.ASSIGNED).toBe(1);
    expect(res.body.data.openTotal).toBe(4);
  });

  it.each([
    { due: "abc" },
    { due: "OVERDUE" },
    { venueId: "0" },
    { venueId: "abc" },
    { venueId: "-1" },
    { venueId: "2147483648" },
    { venueId: "1.5" },
    { assigneeId: "foo" },
    { assigneeId: "0" },
    { venueId: "" },
    "due=today&due=none",
  ])("tasks TC-008: lọc sai %j → 200, coi như Tất cả", async (q) => {
    await mkTask({ createdById: by() });
    await mkTask({ createdById: by(), dueAt: plus(N0, HOUR) });
    const base = await BL(w.QL.cookie);
    const res =
      typeof q === "string"
        ? await BL(w.QL.cookie).query(q)
        : await BL(w.QL.cookie, q as Record<string, unknown>);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(base.body.data);
  });

  it("tasks TC-008, TC-104: lọc đúng đi kèm lọc sai / tham số lạ vẫn áp dụng", async () => {
    const overdue = await mkTask({ createdById: by(), courtId: w.A1.id, dueAt: plus(N0, -HOUR) });
    await mkTask({ createdById: by(), courtId: w.B1.id });
    const r1 = await BL(w.QL.cookie, { due: "overdue", venueId: "abc" });
    expect(allIds(r1, NEW)).toEqual([overdue.id]);
    const r2 = await BL(w.QL.cookie, { foo: "1", venueId: w.A.id });
    expect(allIds(r2, NEW)).toEqual([overdue.id]);
  });
});

describe("tasks TC-009: doneLimit", () => {
  it("80 việc Xong: mặc định / sai → 20; 40 / 500; mở không bị cắt", async () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({
      title: `Xong ${i}`,
      status: DONE,
      assigneeId: w.NV1.user.id,
      createdById: by(),
      completedAt: plus(N0, -(i + 1) * HOUR),
    }));
    await mkTasks(rows);
    await mkTasks(
      Array.from({ length: 300 }, (_, i) => ({
        title: `Giao ${i}`,
        status: ASSIGNED,
        assigneeId: w.NV1.user.id,
        createdById: by(),
        position: i * GAP_(),
      })),
    );
    const r20 = await BL(w.QL.cookie);
    expect(r20.body.data.columns.DONE).toHaveLength(20);
    expect(r20.body.data.columns.ASSIGNED).toHaveLength(300);
    expect(r20.body.data.counts.DONE).toBe(80);
    for (const bad of ["21", "0", "520", "-20", "abc", "20.0", "1e2"]) {
      const r = await BL(w.QL.cookie, { doneLimit: bad });
      expect(r.body.data.doneLimit).toBe(20);
      expect(r.body.data.columns.DONE).toHaveLength(20);
    }
    const r40 = await BL(w.QL.cookie, { doneLimit: "40" });
    expect(r40.body.data.columns.DONE).toHaveLength(40);
    expect(allIds(r40, DONE).slice(0, 20)).toEqual(allIds(r20, DONE));
    const r500 = await BL(w.QL.cookie, { doneLimit: "500" });
    expect(r500.body.data.columns.DONE).toHaveLength(80);
    expect(r500.body.data.counts.DONE).toBe(80);
  });
});

const GAP_ = () => 1024;

describe("tasks TC-011: dữ liệu cho nhãn sau khi gắn", () => {
  it("đơn huỷ / sân ngừng / cụm ngừng / người làm ngừng rồi mở lại", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: `${w.run} Tạm`,
        slug: `qa-tmp-${w.run.toLowerCase()}`,
        address: "x",
        openTime: "06:00",
        closeTime: "22:00",
      },
    });
    const court = await prisma.court.create({
      data: { name: "Sân T", venueId: venue.id, sportId: w.sport.id },
    });
    const courtA = await prisma.court.create({
      data: { name: "Sân T2", venueId: w.A.id, sportId: w.sport.id },
    });
    const booking = await prisma.booking.create({
      data: {
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: plus(N0, 3 * DAY),
        endAt: plus(N0, 3 * DAY + HOUR),
        totalPrice: "100000",
        status: BookingStatus.CONFIRMED,
      },
    });
    const tb = await mkTask({ createdById: by(), bookingId: booking.id });
    const tc = await mkTask({ createdById: by(), courtId: courtA.id });
    const tv = await mkTask({ createdById: by(), courtId: court.id });
    const ta = await mkTask({ createdById: by(), assigneeId: w.NV4.user.id, status: IN_PROGRESS });
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CANCELLED },
    });
    await prisma.court.update({ where: { id: courtA.id }, data: { isActive: false } });
    await prisma.venue.update({ where: { id: venue.id }, data: { isActive: false } });
    await prisma.user.update({ where: { id: w.NV4.user.id }, data: { isActive: false } });
    try {
      const res = await BL(w.QL.cookie);
      const items = [...res.body.data.columns.NEW, ...res.body.data.columns.IN_PROGRESS] as Array<{
        id: number;
        attachment: {
          booking?: { cancelled: boolean };
          court: { isActive: boolean };
          venue: { isActive: boolean };
        } | null;
        assignee: { isActive: boolean } | null;
      }>;
      const f = (id: number) => items.find((t) => t.id === id)!;
      expect(f(tb.id).attachment?.booking?.cancelled).toBe(true);
      expect(f(tc.id).attachment?.court.isActive).toBe(false);
      expect(f(tv.id).attachment?.venue.isActive).toBe(false);
      expect(f(ta.id).assignee?.isActive).toBe(false);
      expect(allIds(res, IN_PROGRESS)).toEqual([ta.id]);
      await prisma.user.update({ where: { id: w.NV4.user.id }, data: { isActive: true } });
      const again = await BL(w.QL.cookie);
      expect(again.body.data.columns.IN_PROGRESS[0].assignee.isActive).toBe(true);
    } finally {
      await prisma.user.update({ where: { id: w.NV4.user.id }, data: { isActive: true } });
      await wipeTasks();
      await deleteBookings({ where: { id: booking.id } });
      await prisma.court.deleteMany({ where: { id: { in: [court.id, courtA.id] } } });
      await prisma.venue.delete({ where: { id: venue.id } });
    }
  });
});

describe("tasks TC-012: GET /api/admin/tasks/:id", () => {
  it("200 TaskView; không tồn tại / đã xoá → 404 cùng body; sai dạng → 400", async () => {
    const t = await mkTask({ createdById: by(), courtId: w.A1.id });
    const ok = await DT(w.QL.cookie, t.id);
    expect(ok.status).toBe(200);
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(ok.body.data).sort()).toEqual(TASK_VIEW_KEYS);
    expect(ok.body.data.id).toBe(t.id);
    // TC-194 (L-5): mô tả chỉ có ở GET /:id, không có trên bảng
    const withDesc = await mkTask({ createdById: by(), description: "Dòng 1\nDòng 2" });
    expect((await DT(w.QL.cookie, withDesc.id)).body.data).toMatchObject({
      description: "Dòng 1\nDòng 2",
      descriptionHidden: false,
    });
    const card = (await BL(w.QL.cookie)).body.data.columns.NEW.find(
      (x: { id: number }) => x.id === withDesc.id,
    );
    expect(card).toBeDefined();
    expect(card).not.toHaveProperty("description");
    await prisma.task.delete({ where: { id: withDesc.id } });
    await prisma.task.delete({ where: { id: t.id } });
    const gone = await DT(w.QL.cookie, t.id);
    const missing = await DT(w.QL.cookie, MISSING_ID);
    expect(gone.status).toBe(404);
    expect(gone.body).toEqual({
      error: {
        code: "TASK_NOT_FOUND",
        message: "Công việc không còn tồn tại. Bảng đã được tải lại.",
      },
    });
    expect(missing.body).toEqual(gone.body);
    for (const bad of ["abc", "0", "1.5", "2147483648"]) {
      expect((await DT(w.QL.cookie, bad)).status).toBe(400);
    }
  });
});

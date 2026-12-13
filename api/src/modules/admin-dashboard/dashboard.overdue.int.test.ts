import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  DAY,
  type DashboardWorld,
  N0,
  dashboardWorld,
  getDash,
  plus,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { BL, allIds, mkTask } from "../../../test/taskFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-060..TC-062: GET /api/admin/dashboard/overdue-tasks (US-05, BR-12, design 2.6)

let w: DashboardWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData(); // dọn việc do QL tạo trước khi xoá người dùng test
  } finally {
    await prisma.$disconnect();
  }
});

const ot = async (query: Record<string, unknown> | string = {}): Promise<number> => {
  const res = await getDash("overdue-tasks", await cookieFor(w.QL.user), query);
  expect(res.status).toBe(200);
  expect(res.headers["cache-control"]).toBe("no-store");
  expect(Object.keys(res.body.data)).toEqual(["count"]);
  expect(res.body.meta).toEqual({ serverTime: new Date().toISOString() });
  return res.body.data.count as number;
};

// Số việc của bảng Kanban với bộ lọc due=overdue (tasks BR-08) – cột Xong bị loại theo định nghĩa
const boardOverdue = async (): Promise<number> => {
  const res = await BL(await cookieFor(w.QL.user), { due: "overdue" });
  expect(res.status).toBe(200);
  return [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS, TaskStatus.DONE].reduce(
    (n, s) => n + allIds(res, s).length,
    0,
  );
};

describe("admin-dashboard TC-060: đúng định nghĩa tasks BR-08", () => {
  it("count tăng đúng 3; hạn = now không quá hạn; Xong không tính; khớp bảng ?due=overdue", async () => {
    const before = await ot();
    const by = w.QL.user.id;
    const assignee = w.NV.user.id;
    await mkTask({ createdById: by, dueAt: plus(N0, -1) }); // Mới, N0 − 1 ms
    await mkTask({
      createdById: by,
      assigneeId: assignee,
      status: TaskStatus.IN_PROGRESS,
      dueAt: plus(N0, -DAY),
    });
    await mkTask({ createdById: by, assigneeId: assignee, dueAt: plus(N0, -DAY) }); // Đã giao
    await mkTask({ createdById: by, dueAt: N0 }); // đúng bây giờ
    await mkTask({ createdById: by, dueAt: plus(N0, 1) });
    await mkTask({
      createdById: by,
      assigneeId: assignee,
      status: TaskStatus.DONE,
      dueAt: plus(N0, -DAY),
    });
    await mkTask({ createdById: by, dueAt: null });
    const after = await ot();
    expect(after - before).toBe(3);
    expect(after).toBe(await boardOverdue());
  });
});

describe("admin-dashboard TC-061: toàn hệ thống, không theo cụm", () => {
  it("việc gắn A1, B1, không gắn; ?venueId=A, ?venueId=abc → 200 cùng count", async () => {
    const by = w.QL.user.id;
    await mkTask({ createdById: by, courtId: w.A1.id, dueAt: plus(N0, -DAY) });
    await mkTask({ createdById: by, courtId: w.B1.id, dueAt: plus(N0, -DAY) });
    await mkTask({ createdById: by, dueAt: plus(N0, -DAY) });
    const plain = await ot();
    expect(await ot({ venueId: w.A.id })).toBe(plain);
    expect(await ot({ venueId: "abc" })).toBe(plain);
    expect(await ot("venueId=1&venueId=2&range=15")).toBe(plain);
  });
});

describe("admin-dashboard TC-062: rỗng", () => {
  it("năm 2031 mà đẩy hạn mọi việc của file ra sau → count không gồm việc của file", async () => {
    await prisma.task.updateMany({
      where: { createdById: w.QL.user.id },
      data: { dueAt: new Date("2040-01-01T00:00:00.000Z") },
    });
    const others = await prisma.task.count({
      where: { dueAt: { lt: N0 }, status: { not: TaskStatus.DONE } },
    });
    expect(await ot()).toBe(others);
    await prisma.task.deleteMany({ where: { createdById: w.QL.user.id } });
    if (others === 0) expect(await ot()).toBe(0);
  });
});

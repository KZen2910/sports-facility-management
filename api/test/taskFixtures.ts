import bcrypt from "bcryptjs";
import request from "supertest";
import { app } from "../src/app";
import type { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role, TaskStatus } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { mkB, plus, vn } from "./adminBookingFixtures";
import { TEST_EMAIL_PREFIX, TEST_PASSWORD } from "./db";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "./venueFixtures";

// Dữ liệu cho test tích hợp tasks (test-cases.md tasks, mục "Dữ liệu dùng chung").
// "Bây giờ" N0 = 09:00:00.000 Thứ Ba 24/11/2026 giờ VN. Test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }) (khoá MySQL, Supertest dùng giờ thật).
// Bảng công việc là MỘT bảng chung (counts, openTotal toàn cục) → mỗi file xoá sạch `tasks` của DB
// test trước khi chạy (wipeTasks) và dọn tasks TRƯỚC users (created_by_id RESTRICT).

export const N0 = new Date("2026-11-24T02:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const GAP = 1024;
export const MISSING_ID = 2_147_483_647;
export { plus, vn };

export const testEmail = (label: string) => `${TEST_EMAIL_PREFIX}${label}-${uid()}@test.local`;

let hashed: Promise<string> | undefined;

export type Who = {
  user: { id: number; role: Role; tokenVersion: number; email: string };
  cookie: string;
};

// Người dùng có vai trò / tên / email / trạng thái cho trước; cookie ký đúng token_version
export const mkUser = async (
  role: Role,
  name: string,
  opts: { email?: string; isActive?: boolean; phone?: string | null } = {},
): Promise<Who> => {
  hashed ??= bcrypt.hash(TEST_PASSWORD, 4);
  const user = await prisma.user.create({
    data: {
      email: opts.email ?? testEmail(role.toLowerCase()),
      name,
      role,
      phone: opts.phone ?? null,
      isActive: opts.isActive ?? true,
      passwordHash: await hashed,
    },
  });
  return { user, cookie: await cookieFor(user) };
};

export const assign = (userId: number, venueIds: number[]) =>
  prisma.staffVenue.createMany({ data: venueIds.map((venueId) => ({ userId, venueId })) });

// Thế giới test (test-cases Quy ước): A "Sao Mai" (A1, A2, A3 ngừng), B "Bình Minh" (B1), X ngừng
// (X1); QL, QL2, QLD (demo), QLS (seed); NV1 (A), NV2 (B), NV3 (ngừng, A), NV4 (A + B), NVS (seed, A);
// KA (khách); đơn DA (A1), DC (A2, huỷ), DX (X1), DS (A3).
export const tasksWorld = async (
  emails: { demoAdmin?: string; seedAdmin?: string; seedStaff?: string } = {},
) => {
  const run = `QA${uid()}`;
  const sport = await createSport({ name: `QA Pickleball ${uid()}` });
  const venue = (name: string, isActive = true) =>
    createVenue({ name: `${run} ${name}`, isActive, openTime: "00:00", closeTime: "24:00" });
  const A = await venue("Sao Mai");
  const A1 = await createCourt(A.id, sport.id, { name: "Sân 1" });
  const A2 = await createCourt(A.id, sport.id, { name: "Sân 2" });
  const A3 = await createCourt(A.id, sport.id, {
    name: "Sân 3",
    isActive: false,
    withPrices: false,
  });
  const B = await venue("Bình Minh");
  const B1 = await createCourt(B.id, sport.id, { name: "Sân 1" });
  const X = await venue("Hoàng Hôn", false);
  const X1 = await createCourt(X.id, sport.id, { name: "Sân 1", withPrices: false });

  const QL = await mkUser(Role.ADMIN, "Quản lý QA");
  const QL2 = await mkUser(Role.ADMIN, "Quản lý QA 2");
  const QLD = await mkUser(Role.ADMIN, "Quản lý Demo", { email: emails.demoAdmin });
  const QLS = await mkUser(Role.ADMIN, "Quản lý Seed", { email: emails.seedAdmin });
  const NV1 = await mkUser(Role.STAFF, "Trần Văn Bình", { phone: "0912345678" });
  const NV2 = await mkUser(Role.STAFF, "Lê An");
  const NV3 = await mkUser(Role.STAFF, "Nhân viên Ngừng", { isActive: false });
  const NV4 = await mkUser(Role.STAFF, "Phạm Hai Cụm");
  const NVS = await mkUser(Role.STAFF, "Nhân viên Seed", { email: emails.seedStaff });
  await assign(NV1.user.id, [A.id]);
  await assign(NV2.user.id, [B.id]);
  await assign(NV3.user.id, [A.id]);
  await assign(NV4.user.id, [A.id, B.id]);
  await assign(NVS.user.id, [A.id]);
  const KA = await mkUser(Role.CUSTOMER, "Nguyễn Khách An", { phone: "0901234567" });

  const DA = await mkB({ userId: KA.user.id, courtId: A1.id, startAt: vn("2026-11-25", "18:00") });
  const DC = await mkB({
    userId: KA.user.id,
    courtId: A2.id,
    startAt: vn("2026-11-25", "18:00"),
    status: BookingStatus.CANCELLED,
  });
  const DX = await mkB({ userId: KA.user.id, courtId: X1.id, startAt: vn("2026-11-26", "18:00") });
  const DS = await mkB({ userId: KA.user.id, courtId: A3.id, startAt: vn("2026-11-26", "18:00") });

  return {
    run,
    sport,
    A,
    A1,
    A2,
    A3,
    B,
    B1,
    X,
    X1,
    QL,
    QL2,
    QLD,
    QLS,
    NV1,
    NV2,
    NV3,
    NV4,
    NVS,
    KA,
    DA,
    DC,
    DX,
    DS,
  };
};
export type TasksWorld = Awaited<ReturnType<typeof tasksWorld>>;

// Việc thẳng bằng Prisma (dựng tình huống, bỏ qua kiểm của API). Mặc định giữ bất biến:
// có người làm → ASSIGNED, DONE → completed_at = N0 − 1 giờ.
export type MkTask = {
  createdById: number;
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  assigneeId?: number | null;
  position?: number;
  version?: number;
  completedAt?: Date | null;
  courtId?: number | null;
  bookingId?: number | null;
  dueAt?: Date | null;
};

export const mkTask = (d: MkTask) => {
  const status =
    d.status ??
    (d.assigneeId === undefined || d.assigneeId === null ? TaskStatus.NEW : TaskStatus.ASSIGNED);
  return prisma.task.create({
    data: {
      title: d.title ?? `Việc ${uid()}`,
      description: d.description ?? null,
      status,
      assigneeId: d.assigneeId ?? null,
      createdById: d.createdById,
      position: d.position ?? 0,
      version: d.version ?? 0,
      completedAt:
        d.completedAt !== undefined
          ? d.completedAt
          : status === TaskStatus.DONE
            ? plus(N0, -HOUR)
            : null,
      courtId: d.courtId ?? null,
      bookingId: d.bookingId ?? null,
      dueAt: d.dueAt ?? null,
    },
  });
};

// Nhiều việc một lần (createMany) – giới hạn 500, cột Xong 80 việc…
export const mkTasks = (rows: Prisma.TaskCreateManyInput[]) =>
  prisma.task.createMany({ data: rows });

export const wipeTasks = () => prisma.task.deleteMany({});

export const cleanupTasksWorld = async () => {
  await wipeTasks();
  await cleanupVenueData();
};

// "Việc không đổi" (test-cases Quy ước)
export const taskRow = (id: number) =>
  prisma.task.findUnique({
    where: { id },
    select: {
      status: true,
      position: true,
      version: true,
      assigneeId: true,
      completedAt: true,
      title: true,
      description: true,
      courtId: true,
      bookingId: true,
      dueAt: true,
      updatedAt: true,
      createdById: true,
    },
  });

// "Bảng không đổi": (id, status, position, version) mọi dòng
export const boardSnapshot = () =>
  prisma.task.findMany({
    select: { id: true, status: true, position: true, version: true },
    orderBy: { id: "asc" },
  });

// Thứ tự id trong một cột theo (position, id)
export const columnIds = async (status: TaskStatus) =>
  (
    await prisma.task.findMany({
      where: { status },
      select: { id: true },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    })
  ).map((t) => t.id);

// ----- Request -----

type R = request.Test;
const withCookie = (req: R, cookie?: string) => (cookie ? req.set("Cookie", cookie) : req);
const withBody = (req: R, body?: unknown) => (body === undefined ? req : req.send(body as object));

export const BL = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/tasks").query(query), cookie);
export const AS = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/tasks/assignees").query(query), cookie);
export const DT = (cookie: string | undefined, id: number | string) =>
  withCookie(request(app).get(`/api/admin/tasks/${id}`), cookie);
export const CR = (cookie: string | undefined, body?: unknown) =>
  withBody(withCookie(request(app).post("/api/admin/tasks"), cookie), body);
export const UP = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).patch(`/api/admin/tasks/${id}`), cookie), body);
export const MV = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).post(`/api/admin/tasks/${id}/move`), cookie), body);
export const DL = (
  cookie: string | undefined,
  id: number | string,
  query: Record<string, unknown> | string = {},
) => {
  const req = request(app).delete(`/api/admin/tasks/${id}`);
  return withCookie(typeof query === "string" ? req.query(query) : req.query(query), cookie);
};
export const MY = (cookie: string | undefined) =>
  withCookie(request(app).get("/api/staff/tasks"), cookie);
export const TR = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).post(`/api/staff/tasks/${id}/transition`), cookie), body);

export const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as Array<{ field: string; message: string }>;

// Khoá TaskView (design 2.3)
// Thẻ trên bảng (GET /api/admin/tasks): KHÔNG có mô tả (review bảo mật L-5)
export const BOARD_TASK_KEYS = [
  "assignee",
  "attachment",
  "completedAt",
  "createdAt",
  "createdBy",
  "dueAt",
  "id",
  "status",
  "title",
  "updatedAt",
  "version",
];

// Một việc đầy đủ (GET /:id, response ghi, Việc của tôi): + description, descriptionHidden (M-3)
export const TASK_VIEW_KEYS = [...BOARD_TASK_KEYS, "description", "descriptionHidden"].sort();

export const allIds = (res: request.Response, status: TaskStatus): number[] =>
  (res.body.data.columns[status] as Array<{ id: number }>).map((t) => t.id);

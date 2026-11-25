import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  AS,
  DT,
  MISSING_ID,
  type TasksWorld,
  assign,
  cleanupTasksWorld,
  mkUser,
  tasksWorld,
  testEmail,
} from "../../../test/taskFixtures";

// tasks danh sách người làm (test-cases mục 6): TC-068..TC-071.
// DB test có thể còn nhân viên của file khác (đã dọn) – so sánh trên tập nhân viên của file này.
let w: TasksWorld;
let mine: Set<number>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
  mine = new Set([w.NV1, w.NV2, w.NV3, w.NV4, w.NVS].map((p) => p.user.id));
});

afterAll(async () => {
  try {
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

type Item = { id: number; name: string; venues: Array<{ id: number; name: string }> };
const own = (items: Item[]) => items.filter((i) => mine.has(i.id));

describe("tasks TC-068, TC-069: danh sách nhân viên đang hoạt động", () => {
  it("tasks TC-068: không lọc – chỉ STAFF đang hoạt động, name ASC, đúng khoá, no-store", async () => {
    const res = await AS(w.QL.cookie);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const items = res.body.data as Item[];
    // Chỉ STAFF đang hoạt động trong toàn bộ danh sách
    const rows = await prisma.user.findMany({
      where: { id: { in: items.map((i) => i.id) } },
      select: { role: true, isActive: true },
    });
    expect(rows.every((r) => r.role === Role.STAFF && r.isActive)).toBe(true);
    const names = own(items).map((i) => i.name);
    expect(names).toEqual(["Lê An", "Nhân viên Seed", "Phạm Hai Cụm", "Trần Văn Bình"]);
    expect(own(items).map((i) => i.id)).not.toContain(w.NV3.user.id);
    for (const item of items) expect(Object.keys(item).sort()).toEqual(["id", "name", "venues"]);
    const nv4 = items.find((i) => i.id === w.NV4.user.id)!;
    expect(nv4.venues.map((v) => v.id).sort((a, b) => a - b)).toEqual(
      [w.A.id, w.B.id].sort((a, b) => a - b),
    );
    expect(JSON.stringify(res.body)).not.toMatch(/email|phone|0912345678/);
  });

  it("tasks TC-069: theo cụm (kể cả cụm ngừng); cụm không tồn tại → []", async () => {
    const ids = async (venueId: number) =>
      ((await AS(w.QL.cookie, { venueId })).body.data as Item[])
        .map((i) => i.id)
        .sort((a, b) => a - b);
    const sorted = (...xs: number[]) => xs.sort((a, b) => a - b);
    expect(await ids(w.A.id)).toEqual(sorted(w.NV1.user.id, w.NV4.user.id, w.NVS.user.id));
    expect(await ids(w.B.id)).toEqual(sorted(w.NV2.user.id, w.NV4.user.id));
    const nv5 = await mkUser(Role.STAFF, "Nhân viên X", { email: testEmail("nv5") });
    await assign(nv5.user.id, [w.X.id]);
    expect(await ids(w.X.id)).toEqual([nv5.user.id]);
    const missing = await AS(w.QL.cookie, { venueId: MISSING_ID });
    expect(missing.status).toBe(200);
    expect(missing.body.data).toEqual([]);
  });
});

describe("tasks TC-070, TC-071: tham số sai, giới hạn 200, thứ tự router", () => {
  it("tasks TC-070: venueId abc / 0 → 400 (Q-QA-12); foo bỏ qua", async () => {
    expect((await AS(w.QL.cookie, { venueId: "abc" })).status).toBe(400);
    expect((await AS(w.QL.cookie, { venueId: "0" })).status).toBe(400);
    expect((await AS(w.QL.cookie, { foo: "1" })).status).toBe(200);
  });

  it("tasks TC-070: 205 nhân viên đang hoạt động → đúng 200 phần tử đầu theo thứ tự", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: `${w.run} Đông`,
        slug: `qa-dong-${w.run.toLowerCase()}`,
        address: "x",
        openTime: "06:00",
        closeTime: "22:00",
      },
    });
    const pw = (await prisma.user.findUniqueOrThrow({ where: { id: w.NV1.user.id } })).passwordHash;
    const emails = Array.from({ length: 205 }, (_, i) => testEmail(`bulk${i}`));
    await prisma.user.createMany({
      data: emails.map((email, i) => ({
        email,
        name: `Đông ${String(i).padStart(3, "0")}`,
        role: Role.STAFF,
        passwordHash: pw,
      })),
    });
    const users = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    });
    await prisma.staffVenue.createMany({
      data: users.map((u) => ({ userId: u.id, venueId: venue.id })),
    });
    try {
      const res = await AS(w.QL.cookie, { venueId: venue.id });
      expect(res.body.data).toHaveLength(200);
      expect((res.body.data as Item[]).map((i) => i.name)).toEqual(
        Array.from({ length: 200 }, (_, i) => `Đông ${String(i).padStart(3, "0")}`),
      );
    } finally {
      await prisma.staffVenue.deleteMany({ where: { venueId: venue.id } });
      await prisma.venue.delete({ where: { id: venue.id } });
    }
  });

  it("tasks TC-071: /assignees khai báo trước /:id", async () => {
    const res = await AS(w.QL.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect((await DT(w.QL.cookie, "assignees")).status).toBe(200);
  });
});

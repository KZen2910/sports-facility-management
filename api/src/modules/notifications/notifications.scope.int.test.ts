import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { plant } from "../../../test/notificationFixtures";
import { cleanupVenueData, createVenue } from "../../../test/venueFixtures";

// notification-center: phạm vi khi đọc (TC-1767..1770, design 2.5, ADR-0011). Cần MySQL test.
type Account = Awaited<ReturnType<typeof createCustomer>>;
let venue: { id: number };
let other: { id: number };
let binh: Account;
let cuong: Account;
let admin: Account;
let an: Account;

const get = (url: string, cookie: string) => request(app).get(url).set("Cookie", cookie);
const count = async (user: Account) =>
  (await get("/api/notifications/unread-count", user.cookie)).body.data.count as number;
const titles = async (user: Account) =>
  ((await get("/api/notifications", user.cookie)).body.data.items as Array<{ title: string }>).map(
    (i) => i.title,
  );

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  venue = await createVenue({ name: "Ánh Dương" });
  other = await createVenue({ name: "Sao Mai" });
  binh = await createCustomer({ role: Role.STAFF, name: "Bình" });
  cuong = await createCustomer({ role: Role.STAFF, name: "Cường" });
  admin = await createCustomer({ role: Role.ADMIN, name: "Quản lý" });
  an = await createCustomer({ name: "An" });
  await prisma.staffVenue.create({ data: { userId: binh.user.id, venueId: venue.id } });
  await prisma.staffVenue.create({ data: { userId: cuong.user.id, venueId: other.id } });
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1767, TC-1768, TC-1769 – lọc theo cụm", () => {
  it("Nhân viên cụm khác không thấy và không sửa được thông báo của Bình", async () => {
    const row = await plant(binh.user.id, { venueId: venue.id });
    expect(await count(cuong)).toBe(0);
    expect(await titles(cuong)).toEqual([]);
    const res = await request(app)
      .patch(`/api/notifications/${row.id}/read`)
      .set("Cookie", cuong.cookie);
    expect(res.status).toBe(404);
    expect(await count(binh)).toBe(1);
  });

  it("gỡ cụm → ẩn ngay; gán lại → hiện lại; Quản lý và khách không bị lọc; vẫn đánh dấu đã đọc được", async () => {
    await prisma.notification.deleteMany({ where: { userId: binh.user.id } });
    const first = await plant(binh.user.id, { venueId: venue.id, title: "A" });
    await plant(binh.user.id, { venueId: venue.id, title: "B", readAt: new Date() });
    await plant(admin.user.id, { venueId: null });
    await plant(an.user.id, { venueId: null });
    expect(await count(binh)).toBe(1);
    await prisma.staffVenue.delete({
      where: { userId_venueId: { userId: binh.user.id, venueId: venue.id } },
    });
    expect(await titles(binh)).toEqual([]);
    expect(await count(binh)).toBe(0);
    expect(await count(admin)).toBe(1);
    expect(await count(an)).toBe(1);
    // TC-1769: dòng đang ẩn vẫn đánh dấu được (kiểm sở hữu, không lọc phạm vi)
    const patch = await request(app)
      .patch(`/api/notifications/${first.id}/read`)
      .set("Cookie", binh.cookie);
    expect(patch.status).toBe(200);
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: first.id } })).readAt,
    ).not.toBeNull();
    await prisma.staffVenue.create({ data: { userId: binh.user.id, venueId: venue.id } });
    expect((await titles(binh)).sort()).toEqual(["A", "B"]);
  });
});

describe("TC-1770 – lọc theo người làm của việc", () => {
  it("việc chuyển người khác hoặc bị xoá → thông báo ẩn", async () => {
    await prisma.notification.deleteMany({
      where: { userId: { in: [binh.user.id, cuong.user.id] } },
    });
    const creator = admin.user.id;
    const task = await prisma.task.create({
      data: {
        title: "Thay lưới",
        createdById: creator,
        assigneeId: binh.user.id,
        status: "ASSIGNED",
      },
    });
    const row = await plant(binh.user.id, { type: "TASK_ASSIGNED", taskId: task.id });
    expect(await count(binh)).toBe(1);
    await prisma.task.update({ where: { id: task.id }, data: { assigneeId: cuong.user.id } });
    expect(await count(binh)).toBe(0);
    expect(await titles(binh)).toEqual([]);
    await plant(cuong.user.id, { type: "TASK_ASSIGNED", taskId: task.id });
    expect(await count(cuong)).toBe(1);
    await prisma.task.delete({ where: { id: task.id } });
    expect(await count(cuong)).toBe(0);
    const patch = await request(app)
      .patch(`/api/notifications/${row.id}/read`)
      .set("Cookie", binh.cookie);
    expect(patch.status).toBe(200);
  });
});

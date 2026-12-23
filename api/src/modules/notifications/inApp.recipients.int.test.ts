import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupVenueData, createVenue } from "../../../test/venueFixtures";
import { findRecipients } from "./inApp.recipients";

// notification-center TC-1778, TC-1791: câu người nhận (design 2.6). Cần MySQL test.
type Account = Awaited<ReturnType<typeof createCustomer>>;
let v1: { id: number };
let v2: { id: number };
let v3: { id: number };
let admin: Account;
let adminOff: Account;
let adminActor: Account;
let staff1: Account;
let staff2: Account;
let both: Account;
let staffOff: Account;
let customer: Account;

const ids = (list: Array<{ userId: number }>) => list.map((r) => r.userId).sort((a, b) => a - b);
const mine = <T extends { userId: number }>(list: T[]): T[] => {
  const all = [admin, adminOff, adminActor, staff1, staff2, both, staffOff, customer].map(
    (a) => a.user.id,
  );
  return list.filter((r) => all.includes(r.userId));
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  v1 = await createVenue({ name: "Ánh Dương" });
  v2 = await createVenue({ name: "Sao Mai" });
  v3 = await createVenue({ name: "Bình Minh" });
  admin = await createCustomer({ role: Role.ADMIN });
  adminOff = await createCustomer({ role: Role.ADMIN });
  adminActor = await createCustomer({ role: Role.ADMIN });
  staff1 = await createCustomer({ role: Role.STAFF });
  staff2 = await createCustomer({ role: Role.STAFF });
  both = await createCustomer({ role: Role.STAFF });
  staffOff = await createCustomer({ role: Role.STAFF });
  customer = await createCustomer();
  await prisma.user.updateMany({
    where: { id: { in: [adminOff.user.id, staffOff.user.id] } },
    data: { isActive: false },
  });
  await prisma.staffVenue.createMany({
    data: [
      { userId: staff1.user.id, venueId: v1.id },
      { userId: staff2.user.id, venueId: v2.id },
      { userId: both.user.id, venueId: v1.id },
      { userId: both.user.id, venueId: v2.id },
      { userId: staffOff.user.id, venueId: v1.id },
    ],
  });
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1791, TC-1778 – người nhận", () => {
  it("Quản lý đang hoạt động + Nhân viên đúng cụm; bỏ actor và tài khoản ngừng; scopeVenueId", async () => {
    const list = mine(
      await findRecipients({
        venueIds: [v1.id],
        actorIds: [adminActor.user.id],
        customerId: null,
      }),
    );
    expect(ids(list)).toEqual(ids([admin, staff1, both].map((a) => ({ userId: a.user.id }))));
    const byId = new Map(list.map((r) => [r.userId, r]));
    expect(byId.get(admin.user.id)).toMatchObject({ role: "ADMIN", scopeVenueId: null });
    expect(byId.get(staff1.user.id)?.scopeVenueId).toBe(v1.id);
    expect(byId.has(staff2.user.id)).toBe(false);
  });

  it("đơn dời giữa hai cụm: Nhân viên cả hai cụm nhận; thuộc 2 cụm → 1 dòng, scope = cụm nhỏ nhất", async () => {
    const list = mine(
      await findRecipients({ venueIds: [v1.id, v2.id], actorIds: [], customerId: null }),
    );
    expect(list.filter((r) => r.userId === both.user.id)).toHaveLength(1);
    expect(list.find((r) => r.userId === both.user.id)?.scopeVenueId).toBe(Math.min(v1.id, v2.id));
    expect(ids(list)).toContain(staff1.user.id);
    expect(ids(list)).toContain(staff2.user.id);
  });

  it("cụm không ai làm: chỉ Quản lý; khách chỉ nhận khi được báo và còn hoạt động", async () => {
    const onlyAdmins = mine(
      await findRecipients({ venueIds: [v3.id], actorIds: [], customerId: null }),
    );
    expect(onlyAdmins.every((r) => r.role === "ADMIN")).toBe(true);
    const withCustomer = mine(
      await findRecipients({ venueIds: [v3.id], actorIds: [], customerId: customer.user.id }),
    );
    expect(withCustomer.find((r) => r.userId === customer.user.id)).toMatchObject({
      role: "CUSTOMER",
      scopeVenueId: null,
    });
    await prisma.user.update({ where: { id: customer.user.id }, data: { isActive: false } });
    const stopped = mine(
      await findRecipients({ venueIds: [v3.id], actorIds: [], customerId: customer.user.id }),
    );
    expect(stopped.find((r) => r.userId === customer.user.id)).toBeUndefined();
  });

  it("danh sách rỗng hợp lệ (không sinh IN ())", async () => {
    await expect(
      findRecipients({ venueIds: [], actorIds: [], customerId: null }),
    ).resolves.toBeDefined();
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { qs } from "../../../test/quickSearchFixtures";
import { N0, TODAY, assign, mkStaffBooking, vn } from "../../../test/staffFixtures";
import {
  cleanupVenueData,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// TC-158: số câu SQL cố định, không phụ thuộc số kết quả (không N+1)
const { queries } = vi.hoisted(() => ({ queries: [] as string[] }));
vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push(e.query);
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

const T = `kq${uid()}`;
let admin: Awaited<ReturnType<typeof createCustomer>>;
let staff: Awaited<ReturnType<typeof createCustomer>>;
let courtId: number;

// Số câu của request, không tính câu users của requireAuth (câu đầu)
const count = async (cookie: string, q: string) => {
  queries.length = 0;
  const res = await qs(cookie, q);
  expect(res.status).toBe(200);
  return queries.length - 1;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createCustomer({ role: Role.ADMIN });
  staff = await createCustomer({ role: Role.STAFF });
  const venue = await createVenue({ name: `${T} Cụm` });
  courtId = (await createCourt(venue.id, (await createSport()).id, { name: "Sân 1" })).id;
  await assign(staff.user.id, venue.id);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-158: số câu SQL cố định", () => {
  it("ADMIN ≤ 4, không đổi theo số kết quả; STAFF 2", async () => {
    const one = await createCustomer({ name: `${T} Một` });
    const b = await mkStaffBooking({ userId: one.user.id, courtId, startAt: vn(TODAY, "18:00") });
    const adminOne = await count(admin.cookie, `#${b.id}`);
    const staffOne = await count(staff.cookie, `${T} Một`);
    for (let i = 0; i < 49; i++) {
      const k = await createCustomer({ name: `${T} Một ${i}` });
      await mkStaffBooking({ userId: k.user.id, courtId, startAt: vn(TODAY, "19:00") });
    }
    const adminMany = await count(admin.cookie, `${T} Một`);
    const adminCode = await count(admin.cookie, `#${b.id}`);
    const staffMany = await count(staff.cookie, `${T} Một`);
    expect(adminOne).toBeLessThanOrEqual(4);
    expect(adminCode).toBe(adminOne);
    expect(adminMany).toBeLessThanOrEqual(4);
    expect(staffOne).toBe(2);
    expect(staffMany).toBe(2);
  });
});

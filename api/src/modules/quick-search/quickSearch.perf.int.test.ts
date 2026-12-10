import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { qs } from "../../../test/quickSearchFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// TC-159: seed + 5.000 khách giả, Quản lý tìm theo tên và SĐT, 20 lần, trung vị < 300 ms
const CUSTOMERS = 5_000;
const RUNS = 20;
const LIMIT_MS = 300;
let admin: Awaited<ReturnType<typeof createCustomer>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createCustomer({ role: Role.ADMIN });
  const first = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Võ", "Đặng", "Bùi"];
  const last = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Khánh", "Linh", "Minh", "Phúc"];
  const rows = Array.from({ length: CUSTOMERS }, (_, i) => ({
    email: uniqueEmail(`perf${i}`),
    name: `${first[i % first.length]} Văn ${last[i % last.length]} ${i}`,
    phone: `09${String(10_000_000 + i * 7).slice(0, 8)}`,
    role: Role.CUSTOMER,
    passwordHash: "x",
  }));
  for (let i = 0; i < rows.length; i += 1_000) {
    await prisma.user.createMany({ data: rows.slice(i, i + 1_000) });
  }
  await prisma.$executeRawUnsafe("ANALYZE TABLE users");
}, 120_000);

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
}, 60_000);

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe("TC-159: 5.000 khách – trung vị < 300 ms", () => {
  it.each([
    ["tên", "nguyen van binh"],
    ["SĐT", "0910"],
  ])(
    "tìm theo %s",
    async (_label, q) => {
      expect((await qs(admin.cookie, q)).status).toBe(200); // khởi động
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        const res = await qs(admin.cookie, q);
        times.push(performance.now() - t0);
        expect(res.status).toBe(200);
      }
      expect(median(times)).toBeLessThan(LIMIT_MS);
    },
    60_000,
  );
});

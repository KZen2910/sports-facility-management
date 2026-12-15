import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { dashboardWorld, type DashboardWorld } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getAnalyticsFile,
  getExpenses,
  mkExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { loadWorkbook, sheetRows } from "../../../test/xlsx";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics review T-1 (BR-16): người xem demo không thấy tên / ghi chú của người ngoài seed

const { DEMO_ADMIN, SEED_AUTHOR } = vi.hoisted(() => {
  const r = Math.random().toString(36).slice(2, 10);
  return { DEMO_ADMIN: `t1-demo-${r}@test.local`, SEED_AUTHOR: `t1-seed-${r}@test.local` };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_AUTHOR] }));

type Item = { id: number; note: string | null; updatedBy: { id: number; name: string } };

let w: DashboardWorld;
let ids: number[];
let seedAdmin: { id: number; name: string };
let outsider: { id: number; name: string };
let demo: string;
let normal: string;

const itemsOf = async (cookie: string, venueId: number): Promise<Item[]> => {
  const res = await getExpenses(cookie, { month: "2026-12", venueId });
  expect(res.status).toBe(200);
  return (res.body.data.venues[0] as { items: Item[] }).items;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
  await prisma.user.update({ where: { id: w.QL.user.id }, data: { email: SEED_AUTHOR } });
  seedAdmin = { id: w.QL.user.id, name: w.QL.user.name };
  const other = await createCustomer({ role: Role.ADMIN });
  outsider = { id: other.user.id, name: other.user.name };
  demo = await cookieFor(w.QLD.user);
  normal = other.cookie;
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeExpenses(ids);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses(ids);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const seedItems = async () => {
  await mkExpense({
    venueId: w.A.id,
    month: "2026-12",
    category: "ELECTRICITY",
    amount: 1_000_000,
    userId: seedAdmin.id,
    note: "Ghi chú của seed",
  });
  await mkExpense({
    venueId: w.A.id,
    month: "2026-12",
    category: "WATER",
    amount: 2_000_000,
    userId: outsider.id,
    note: "Bí mật của người thật",
  });
  await mkExpense({
    venueId: w.A.id,
    month: "2026-12",
    category: "RENT",
    amount: 3_000_000,
    userId: outsider.id,
    note: null,
  });
};

describe("T-1 E1: người xem là tài khoản demo", () => {
  it("khoản của người ngoài seed: tên 'Quản lý', note '' (null giữ null); khoản của seed giữ nguyên", async () => {
    await seedItems();
    const items = await itemsOf(demo, w.A.id);
    expect(items).toHaveLength(3);
    const seed = items.find((i) => i.updatedBy.id === seedAdmin.id);
    expect(seed).toMatchObject({ note: "Ghi chú của seed", updatedBy: { name: seedAdmin.name } });
    const foreign = items.filter((i) => i.updatedBy.id === outsider.id);
    expect(foreign.map((i) => i.note).sort()).toEqual(["", null].sort());
    for (const i of foreign) expect(i.updatedBy.name).toBe("Quản lý");
    expect(JSON.stringify(items)).not.toContain("Bí mật của người thật");
    expect(JSON.stringify(items)).not.toContain(outsider.name);
  });

  it("khoản do ngoài seed tạo rồi seed sửa: ghi chú vẫn bị che (tạo HOẶC sửa lần cuối)", async () => {
    const row = await mkExpense({
      venueId: w.B.id,
      month: "2026-12",
      amount: 5_000,
      userId: outsider.id,
      note: "Của người tạo thật",
    });
    await prisma.venueExpense.update({
      where: { id: row.id },
      data: { updatedById: seedAdmin.id },
    });
    const [item] = await itemsOf(demo, w.B.id);
    expect(item?.note).toBe("");
    expect(item?.updatedBy.name).toBe(seedAdmin.name);
  });
});

describe("T-1 E1: người xem không phải demo → không đổi gì", () => {
  it("thấy đủ tên và ghi chú của mọi người", async () => {
    await seedItems();
    const items = await itemsOf(normal, w.A.id);
    expect(items.find((i) => i.note === "Bí mật của người thật")?.updatedBy.name).toBe(
      outsider.name,
    );
    expect(items.find((i) => i.updatedBy.id === seedAdmin.id)?.updatedBy.name).toBe(seedAdmin.name);
  });
});

describe("T-1 A6: sheet Chi phí", () => {
  const notes = async (cookie: string): Promise<unknown[]> => {
    const res = await getAnalyticsFile(cookie, {
      from: "2026-12-01",
      to: "2026-12-31",
      venueId: w.A.id,
    });
    expect(res.status).toBe(200);
    const wb = await loadWorkbook(res.body as Buffer);
    return sheetRows(wb, "Chi phí")
      .slice(1)
      .map((r) => r[4]);
  };

  it("demo: ghi chú của người ngoài seed trống; của seed còn nguyên", async () => {
    await seedItems();
    const got = await notes(demo);
    expect(got).toContain("Ghi chú của seed");
    expect(got).not.toContain("Bí mật của người thật");
    expect(got.filter((n) => n === null || n === "" || n === undefined)).toHaveLength(2);
  });

  it("không phải demo: đủ ghi chú", async () => {
    await seedItems();
    const got = await notes(normal);
    expect(got).toContain("Ghi chú của seed");
    expect(got).toContain("Bí mật của người thật");
  });
});

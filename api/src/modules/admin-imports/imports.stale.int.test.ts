import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  confirmReq,
  fOk,
  importWorld,
  previewId,
  resetVenue,
} from "../../../test/importFixtures";
import { rulesOf } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { previewStore } from "./imports.store";

// excel-import TC-H13 (Int): người khác tạo "Sân 3" GIỮA bước dựng lại kế hoạch và `court.createMany` →
// P2002 `courts_venue_id_name_key` → 409 IMPORT_STALE, rollback. Cách ép: bọc `prisma.$transaction` để ngay
// trước `tx.court.createMany` chèn "Sân 3" bằng KẾT NỐI RIÊNG (client gốc, đã commit). Chỉ bọc đúng một
// lệnh; mọi thứ khác đi thẳng xuống Prisma thật.
const hook = vi.hoisted(() => ({ beforeCreateMany: null as null | (() => Promise<void>) }));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const real = original.prisma;
  const bindFns = <T extends object>(target: T, prop: string | symbol): unknown => {
    const value = Reflect.get(target, prop, target) as unknown;
    return typeof value === "function"
      ? (value as (...a: unknown[]) => unknown).bind(target)
      : value;
  };
  const wrapTx = <T extends object>(tx: T): T =>
    new Proxy(tx, {
      get(target, prop) {
        if (prop !== "court") return bindFns(target, prop);
        const court = (target as unknown as { court: object }).court;
        return new Proxy(court, {
          get(c, name) {
            if (name !== "createMany") return bindFns(c, name);
            return async (...args: unknown[]) => {
              const run = hook.beforeCreateMany;
              hook.beforeCreateMany = null;
              if (run) await run();
              return (c as { createMany: (...a: unknown[]) => Promise<unknown> }).createMany(
                ...args,
              );
            };
          },
        });
      },
    });
  const wrapped = new Proxy(real, {
    get(target, prop) {
      if (prop !== "$transaction") return bindFns(target, prop);
      return (fn: unknown, options: unknown) =>
        typeof fn === "function"
          ? (target.$transaction as (...a: unknown[]) => Promise<unknown>).call(
              target,
              (tx: object) => (fn as (t: object) => Promise<unknown>)(wrapTx(tx)),
              options,
            )
          : (target.$transaction as (...a: unknown[]) => Promise<unknown>).call(
              target,
              fn,
              options,
            );
    },
  });
  return { ...original, prisma: wrapped };
});

let w: ImportWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  hook.beforeCreateMany = null;
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("excel-import TC-H13: P2002 khi tạo sân mới", () => {
  it("'Sân 3' xuất hiện giữa dựng lại kế hoạch và createMany → 409 IMPORT_STALE, không khung nào bị xoá / chèn", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    const rulesBefore = await rulesOf([w.venue.c1.id, w.venue.c2.id]);
    let inserted = false;
    hook.beforeCreateMany = async () => {
      await prisma.court.create({
        data: { venueId: w.venue.id, name: "Sân 3", sportId: w.pick.id },
      });
      inserted = true;
    };

    const res = await confirmReq(w.QL.cookie, { previewId: id });

    expect(inserted, "đã chèn Sân 3 đúng lúc").toBe(true);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("IMPORT_STALE");
    expect(await rulesOf([w.venue.c1.id, w.venue.c2.id])).toEqual(rulesBefore); // rollback
    const court3 = await prisma.court.findMany({ where: { venueId: w.venue.id, name: "Sân 3" } });
    expect(court3).toHaveLength(1); // chỉ bản của người kia
    expect(await prisma.priceRule.count({ where: { courtId: court3[0]?.id ?? 0 } })).toBe(0);
    // lỗi dứt khoát: bản xem trước bị xoá
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(410);
  });
});

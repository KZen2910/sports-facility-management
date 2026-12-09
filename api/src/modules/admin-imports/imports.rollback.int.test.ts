import http from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { ensureTestDatabase } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import {
  type ImportWorld,
  confirmReq,
  fOk,
  importApp,
  importWorld,
  previewId,
  resetVenue,
  venueSnapshot,
} from "../../../test/importFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { sleep } from "../../../test/pricingFixtures";
import { publishSlots } from "../browse/slots.events";
import { createRules } from "../pricing/pricing.write";
import { previewStore } from "./imports.store";

// excel-import TC-I10..I14 (Int): rollback hoàn toàn, thử lại deadlock, 1205 / P2028, client ngắt,
// thứ tự câu SQL.

vi.mock("../pricing/pricing.write", async (original) => {
  const actual = await original<typeof import("../pricing/pricing.write")>();
  return { ...actual, createRules: vi.fn(actual.createRules) };
});
vi.mock("../browse/slots.events", async (original) => {
  const actual = await original<typeof import("../browse/slots.events")>();
  return { ...actual, publishSlots: vi.fn(actual.publishSlots) };
});

let w: ImportWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  resetDeadlockRetryCount();
  vi.mocked(publishSlots).mockClear();
  await resetVenue(w.venue, w.pick.id);
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ok = () => fOk(w.pick.name);
const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("giả lập CANARY-SQL", { code, clientVersion: "test" });

describe("excel-import TC-I10: lỗi giữa chừng → rollback hoàn toàn", () => {
  it("createRules ném lỗi sau khi đã ghi một phần → 500, DB y nguyên, entry về READY, thử lại 200", async () => {
    const actual = await vi.importActual<typeof import("../pricing/pricing.write")>(
      "../pricing/pricing.write",
    );
    const id = await previewId(w.QL.cookie, w.venue.id, ok());
    const before = await venueSnapshot(w.venue.id);
    vi.mocked(createRules).mockImplementationOnce(async (tx, data) => {
      await actual.createRules(tx, data.slice(0, 1));
      throw new Error("CANARY-ROLLBACK");
    });
    const logs = captureLogs();
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    logs.stop();
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("CANARY");
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
    expect(publishSlots).not.toHaveBeenCalled();
    expect(logs.entries().find((e) => e.event === "excel_import")?.result).toBe("ERROR");
    // entry về READY: bấm lại được
    const again = await confirmReq(w.QL.cookie, { previewId: id });
    expect(again.status).toBe(200);
    expect(again.body.data.rulesWritten).toBe(28);
  });
});

describe("excel-import TC-I11, I12: deadlock, hết hạn chờ khoá", () => {
  it("deadlock 1 lần → tự thử lại và 200; 3 lần liên tiếp → 503 SERVER_BUSY, entry READY", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, ok());
    const spy = vi.spyOn(prisma, "$transaction");
    spy.mockRejectedValueOnce(knownError("P2034"));
    const first = await confirmReq(w.QL.cookie, { previewId: id });
    expect(first.status).toBe(200);
    expect(getDeadlockRetryCount()).toBe(1);

    await resetVenue(w.venue, w.pick.id);
    const id2 = await previewId(w.QL.cookie, w.venue.id, ok());
    const before = await venueSnapshot(w.venue.id);
    spy.mockRejectedValueOnce(knownError("P2034"));
    spy.mockRejectedValueOnce(knownError("P2034"));
    spy.mockRejectedValueOnce(knownError("P2034"));
    const busy = await confirmReq(w.QL.cookie, { previewId: id2 });
    expect(busy.status).toBe(503);
    expect(busy.body.error.code).toBe("SERVER_BUSY");
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
    expect((await confirmReq(w.QL.cookie, { previewId: id2 })).status).toBe(200);
  });

  it("P2028 (hết hạn transaction / chờ khoá) → 503, rollback, entry READY, xác nhận lại 200", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, ok());
    const before = await venueSnapshot(w.venue.id);
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(knownError("P2028"));
    const res = await confirmReq(w.QL.cookie, { previewId: id });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("SERVER_BUSY");
    expect(JSON.stringify(res.body)).not.toContain("CANARY");
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
    vi.restoreAllMocks();
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
  });
});

describe("excel-import TC-I13: client ngắt kết nối ngay sau khi gửi confirm", () => {
  it("server hoàn tất hoặc rollback hoàn toàn; xác nhận lại không ghi lần 2; kho không kẹt", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, ok());
    const server = await listen(importApp());
    try {
      await new Promise<void>((resolve) => {
        const body = JSON.stringify({ previewId: id });
        const req = http.request(
          {
            host: "127.0.0.1",
            port: server.port,
            path: "/api/admin/imports/confirm",
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(body),
              Cookie: w.QL.cookie,
            },
          },
          () => undefined,
        );
        req.on("error", () => resolve());
        req.on("close", () => resolve());
        req.end(body, () => setTimeout(() => req.destroy(), 1));
      });
      await sleep(1500);
    } finally {
      await server.close();
    }
    const courts = await prisma.court.count({ where: { venueId: w.venue.id } });
    const done = courts === 3;
    const again = await confirmReq(w.QL.cookie, { previewId: id });
    if (done) {
      expect(again.status).toBe(410);
      expect(await prisma.court.count({ where: { venueId: w.venue.id } })).toBe(3);
    } else {
      expect(again.status).toBe(200);
    }
    expect(previewStore.size).toBe(0);
  });
});

describe("excel-import TC-I14: thứ tự câu SQL của confirm", () => {
  it("courts FOR UPDATE (đầu tiên) → venues FOR SHARE → sports FOR SHARE → xoá theo khoá chính → chèn", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, ok());
    const log: string[] = [];
    const real = prisma.$transaction.bind(prisma) as (
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options?: unknown,
    ) => Promise<unknown>;
    const record = (text: string) => log.push(text.replace(/\s+/g, " ").trim());
    vi.spyOn(prisma, "$transaction").mockImplementation(((
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options?: unknown,
    ) =>
      real(
        (tx) =>
          fn(
            new Proxy(tx, {
              get(target, prop) {
                const value: unknown = Reflect.get(target, prop);
                if (prop === "$queryRaw" || prop === "$executeRaw") {
                  return (strings: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
                    record(
                      Array.isArray(strings) ? strings.join("?") : (strings as Prisma.Sql).sql,
                    );
                    return (value as (...a: unknown[]) => unknown).call(target, strings, ...values);
                  };
                }
                if (prop === "priceRule") {
                  const delegate = value as Record<string, (...a: unknown[]) => unknown>;
                  return new Proxy(delegate, {
                    get(d, m) {
                      const fn2 = Reflect.get(d, m) as (...a: unknown[]) => unknown;
                      return (...args: unknown[]) => {
                        record(`priceRule.${String(m)} ${JSON.stringify(args[0])}`);
                        return fn2.apply(d, args);
                      };
                    },
                  });
                }
                return typeof value === "function"
                  ? (value as (...a: unknown[]) => unknown).bind(target)
                  : value;
              },
            }),
          ),
        options,
      )) as never);
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    expect(log[0]).toMatch(/FROM courts WHERE id IN \(.*\) ORDER BY id FOR UPDATE/);
    const at = (re: RegExp) => log.findIndex((l) => re.test(l));
    const venues = at(/FROM venues WHERE id IN .* FOR SHARE/);
    const sports = at(/FROM sports WHERE id IN .* ORDER BY id FOR SHARE/);
    const del = at(/priceRule\.deleteMany .*"id":\{"in"/);
    const insert = at(/INSERT INTO price_rules/);
    expect(venues).toBeGreaterThan(0);
    expect(sports).toBeGreaterThan(venues);
    expect(del).toBeGreaterThan(sports);
    expect(insert).toBeGreaterThan(del);
    expect(log.some((l) => /deleteMany .*courtId/.test(l))).toBe(false);
  });
});

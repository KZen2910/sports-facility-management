import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  D31,
  bookingRow,
  exportApp,
  exportWorld,
  getExport,
  insertBookings,
  listen,
  queryString,
  rawGet,
  makeGate,
  sleep,
  waitFor,
} from "../../../test/exportFixtures";
import { cleanupVenueData, createCourt, createVenue, uid } from "../../../test/venueFixtures";
import { unzipParts } from "../../../test/xlsx";
import { createExportLock } from "./exports.lock";

// excel-export TC-H08, H09, I12..I15: lỗi trước / sau byte đầu, client ngắt, quá hạn.
let w: ExportWorld;
let venueId = 0;
const Q = () => ({ from: D1, to: D31, venueId });
const PATH = () => `/api/admin/exports/bookings${queryString(Q())}`;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  const v = await createVenue({ name: `QA Stream ${uid()}` });
  venueId = v.id;
  const c = await createCourt(v.id, w.sport.id, { name: "Sân S" });
  await insertBookings(
    Array.from({ length: 120 }, (_, k) =>
      bookingRow({
        userId: w.KA.user.id,
        courtId: c.id,
        date: `2026-12-${String((k % 28) + 1).padStart(2, "0")}`,
        time: `${String(6 + (k % 15)).padStart(2, "0")}:00`,
        status: BookingStatus.CONFIRMED,
      }),
    ),
  );
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const lastLog = (logs: ReturnType<typeof captureLogs>) =>
  logs.entries().filter((e) => e["event"] === "excel_export");

describe("excel-export TC-H08/H09: lỗi trước byte đầu", () => {
  it("TC-H08: transaction hết kết nối → 503 SERVER_BUSY, JSON, khoá nhả", async () => {
    const lock = createExportLock();
    const logs = captureLogs();
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unable to start a transaction", {
        code: "P2028",
        clientVersion: "test",
      }),
    );
    const res = await getExport(w.QL.cookie, Q(), exportApp({ lock }));
    logs.stop();
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("SERVER_BUSY");
    expect(res.headers["content-disposition"]).toBeUndefined();
    expect(res.headers["content-type"]).toContain("application/json");
    expect(lock.size).toBe(0);
    expect(lastLog(logs)).toHaveLength(1);
  });

  it("TC-H09: lỗi trước start → 500 JSON, không Content-Disposition, log ERROR, vẫn sống", async () => {
    const lock = createExportLock();
    const logs = captureLogs();
    const app = exportApp({
      lock,
      hooks: {
        beforeStart: () => {
          throw new Error("boom");
        },
      },
    });
    const res = await getExport(w.QL.cookie, Q(), app);
    logs.stop();
    expect(res.status).toBe(500);
    expect(res.headers["content-disposition"]).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("PK");
    expect(lastLog(logs)[0]).toMatchObject({ result: "ERROR" });
    expect(lock.size).toBe(0);
    expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
  });
});

describe("excel-export TC-I12: client ngắt", () => {
  it("dừng đọc lô, nhả khoá, log CLIENT_CLOSED", async () => {
    const lock = createExportLock();
    let batches = 0;
    const { port, close } = await listen(
      exportApp({
        lock,
        batchSize: 5,
        hooks: {
          beforeBatch: async () => {
            batches++;
            await sleep(20);
          },
        },
      }),
    );
    const logs = captureLogs();
    try {
      const r = await rawGet(port, PATH(), w.QL.cookie, { onChunk: () => true }).done;
      expect(r.broken).toBe(true);
      await waitFor(() => lock.size === 0);
      const atCut = batches;
      await sleep(500);
      expect(batches).toBeLessThanOrEqual(atCut + 1);
      expect(batches).toBeLessThan(24);
      expect(lastLog(logs)[0]).toMatchObject({ result: "CLIENT_CLOSED" });
    } finally {
      logs.stop();
      await close();
    }
    expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
  });
});

describe("excel-export TC-I13/I14: lỗi sau byte đầu", () => {
  const failing = (
    hooks: Parameters<typeof exportApp>[0] extends infer O
      ? NonNullable<O> extends { hooks?: infer H }
        ? H
        : never
      : never,
  ) => hooks;

  it.each([
    [
      "TC-I13 lỗi ở lô 2",
      failing({
        beforeBatch: (i: number) => {
          if (i === 1) throw Object.assign(new Error("CANARY-NAME db"), { code: "ER_X" });
        },
      }),
    ],
    [
      "TC-I14 lỗi sau lô cuối",
      failing({
        beforeFinish: () => {
          throw new Error("CANARY-NAME fin");
        },
      }),
    ],
  ])("%s: kết nối bị huỷ, file không mở được, không JSON lẫn vào", async (_n, hooks) => {
    const lock = createExportLock();
    const { port, close } = await listen(exportApp({ lock, batchSize: 40, hooks }));
    const logs = captureLogs();
    try {
      const r = await rawGet(port, PATH(), w.QL.cookie).done;
      expect(r.status).toBe(200);
      expect(r.broken).toBe(true);
      expect(r.bytes.subarray(0, 2).toString()).toBe("PK");
      expect(r.bytes.toString("latin1")).not.toContain('"error"');
      await expect(unzipParts(r.bytes)).rejects.toThrow();
      await waitFor(() => lock.size === 0);
      const entry = lastLog(logs);
      expect(entry).toHaveLength(1);
      expect(entry[0]).toMatchObject({ result: "INTERRUPTED" });
      expect(entry[0]?.["errorCode"]).toBeDefined();
      expect(logs.lines.join("\n")).not.toContain("CANARY");
    } finally {
      logs.stop();
      await close();
    }
    expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
  });
});

describe("excel-export TC-I12b: client ngắt đúng lúc chuẩn bị kết thúc zip", () => {
  it("huỷ ở beforeFinish → finish() ném ngay, đúng 1 dòng log CLIENT_CLOSED, khoá nhả", async () => {
    const lock = createExportLock();
    const atFinish = makeGate();
    const proceed = makeGate();
    const { port, close } = await listen(
      exportApp({
        lock,
        hooks: {
          beforeFinish: async () => {
            atFinish.open();
            await proceed.wait();
          },
        },
      }),
    );
    const logs = captureLogs();
    try {
      const request = rawGet(port, PATH(), w.QL.cookie);
      await atFinish.wait();
      request.req.destroy();
      await request.done;
      await sleep(50); // `close` của response đã chạy, tín hiệu huỷ đã bật
      proceed.open();
      await waitFor(() => lock.size === 0);
      await waitFor(() => lastLog(logs).length >= 1);
      await sleep(100);
      expect(lastLog(logs)).toHaveLength(1);
      expect(lastLog(logs)[0]).toMatchObject({ result: "CLIENT_CLOSED" });
    } finally {
      proceed.open();
      logs.stop();
      await close();
    }
  });
});

describe("excel-export TC-I15b: hạn cứng có hiệu lực cả ở giai đoạn kết thúc zip", () => {
  it("quá hạn trong lúc chuẩn bị kết thúc → TIMEOUT, kết nối bị cắt, khoá nhả", async () => {
    const lock = createExportLock();
    const { port, close } = await listen(
      exportApp({ lock, timeoutMs: 300, hooks: { beforeFinish: () => sleep(600) } }),
    );
    const logs = captureLogs();
    try {
      const r = await rawGet(port, PATH(), w.QL.cookie).done;
      expect(r.broken).toBe(true);
      await waitFor(() => lock.size === 0);
      await waitFor(() => lastLog(logs).length >= 1);
      expect(lastLog(logs)).toHaveLength(1);
      expect(lastLog(logs)[0]).toMatchObject({ result: "TIMEOUT" });
      await expect(unzipParts(r.bytes)).rejects.toThrow();
    } finally {
      logs.stop();
      await close();
    }
  });
});

describe("excel-export TC-I15: quá hạn", () => {
  it("timeoutMs=50 → log TIMEOUT, khoá nhả", async () => {
    const lock = createExportLock();
    const logs = captureLogs();
    const { port, close } = await listen(
      exportApp({ lock, timeoutMs: 50, batchSize: 5, hooks: { beforeBatch: () => sleep(120) } }),
    );
    try {
      await rawGet(port, PATH(), w.QL.cookie).done;
      await waitFor(() => lock.size === 0);
      await waitFor(() => lastLog(logs).length === 1);
      expect(lastLog(logs)[0]).toMatchObject({ result: "TIMEOUT" });
    } finally {
      logs.stop();
      await close();
    }
  });
});

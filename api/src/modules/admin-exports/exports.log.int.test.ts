import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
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
  sleep,
  waitFor,
  type ExportWorld,
} from "../../../test/exportFixtures";
import { cleanupVenueData, createCourt, createVenue, uid } from "../../../test/venueFixtures";
import { loadWorkbook, sheetRows } from "../../../test/xlsx";
import { SHEET_NAMES } from "./exports.view";
import { createExportLock } from "./exports.lock";

// excel-export TC-J01..J05: đúng một dòng log, không rò dữ liệu cá nhân.
let w: ExportWorld;
let venueId = 0;
const Q = () => ({ from: D1, to: D31, venueId });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  const canary = await createCustomer({ name: "CANARY-NAME", phone: "0900CANARY" });
  const v = await createVenue({ name: `QA Log ${uid()}` });
  venueId = v.id;
  const c = await createCourt(v.id, w.sport.id, { name: "Sân L" });
  await insertBookings(
    Array.from({ length: 12 }, (_, k) =>
      bookingRow({
        userId: canary.user.id,
        courtId: c.id,
        date: `2026-12-${String(k + 1).padStart(2, "0")}`,
        time: "09:00",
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

const exportLines = (logs: ReturnType<typeof captureLogs>) =>
  logs.entries().filter((e) => e["event"] === "excel_export");

describe("excel-export TC-J01/J02/J05: lần xuất thành công", () => {
  it("một dòng, đúng tập khoá, không CANARY, không token / cookie", async () => {
    const logs = captureLogs();
    const res = await getExport(w.QL.cookie, { ...Q(), q: "CANARY-NAME" });
    logs.stop();
    expect(res.status).toBe(200);
    const lines = exportLines(logs);
    expect(lines).toHaveLength(1);
    const entry = lines[0] ?? {};
    const allowed = new Set([
      "level",
      "time",
      "pid",
      "hostname",
      "msg",
      "event",
      "userId",
      "from",
      "to",
      "venueId",
      "courtId",
      "status",
      "hasQ",
      "rows",
      "ms",
      "result",
      "name",
      "service",
      "env",
    ]);
    for (const k of Object.keys(entry)) expect(allowed.has(k), k).toBe(true);
    expect(entry).toMatchObject({ result: "OK", hasQ: true, rows: 12, userId: w.QL.user.id });
    const rows = sheetRows(await loadWorkbook(res.body as Buffer), SHEET_NAMES[5]);
    expect(rows).toHaveLength(13);
    const all = logs.lines.join("\n");
    expect(all).not.toContain("CANARY");
    expect(all).not.toContain("0900");
    expect(all).not.toMatch(/token|password|passwordHash|set-cookie/i);
    expect(all).not.toContain(w.QL.cookie.split("=")[1]?.split(";")[0] ?? "NO-COOKIE");
    for (const l of logs.entries()) {
      const url = (l["req"] as { url?: string } | undefined)?.url;
      if (url) expect(url).not.toContain("?");
    }
  });
});

describe("excel-export TC-J03: mã result", () => {
  it("OK, TOO_LARGE, VENUE_NOT_FOUND, INTERRUPTED, CLIENT_CLOSED, TIMEOUT, ERROR", async () => {
    const results: string[] = [];
    const run = async (app: ReturnType<typeof exportApp>, query: Record<string, unknown> = Q()) => {
      const logs = captureLogs();
      await getExport(w.QL.cookie, query, app);
      logs.stop();
      const lines = exportLines(logs);
      expect(lines).toHaveLength(1);
      results.push(String(lines[0]?.["result"]));
    };
    await run(exportApp());
    await run(exportApp({ maxRows: 3 }));
    await run(exportApp(), { ...Q(), venueId: 999_999_999 });
    await run(
      exportApp({
        hooks: {
          beforeStart: () => {
            throw new Error("x");
          },
        },
      }),
    );
    expect(results).toEqual(["OK", "TOO_LARGE", "VENUE_NOT_FOUND", "ERROR"]);

    const streamed = async (opts: Parameters<typeof exportApp>[0], onChunk?: () => boolean) => {
      const lock = createExportLock();
      const { port, close } = await listen(exportApp({ ...opts, lock }));
      const logs = captureLogs();
      try {
        await rawGet(port, `/api/admin/exports/bookings${queryString(Q())}`, w.QL.cookie, {
          ...(onChunk ? { onChunk } : {}),
        }).done;
        await waitFor(() => lock.size === 0);
        await waitFor(() => exportLines(logs).length === 1);
        await sleep(100);
        expect(exportLines(logs)).toHaveLength(1);
        return String(exportLines(logs)[0]?.["result"]);
      } finally {
        logs.stop();
        await close();
      }
    };
    expect(
      await streamed({
        batchSize: 5,
        hooks: {
          beforeBatch: (i) => {
            if (i === 1) throw new Error("x");
          },
        },
      }),
    ).toBe("INTERRUPTED");
    expect(
      await streamed({ batchSize: 2, hooks: { beforeBatch: () => sleep(30) } }, () => true),
    ).toBe("CLIENT_CLOSED");
    expect(
      await streamed({ timeoutMs: 50, batchSize: 2, hooks: { beforeBatch: () => sleep(120) } }),
    ).toBe("TIMEOUT");
  });
});

describe("excel-export TC-J04: lỗi không rò message", () => {
  it("message chứa CANARY không vào log", async () => {
    const lock = createExportLock();
    const { port, close } = await listen(
      exportApp({
        lock,
        batchSize: 5,
        hooks: {
          beforeBatch: (i) => {
            if (i === 1)
              throw Object.assign(new Error("CANARY-NAME q=CANARY-Q"), { code: "ER_BAD" });
          },
        },
      }),
    );
    const logs = captureLogs();
    try {
      await rawGet(
        port,
        `/api/admin/exports/bookings${queryString({ ...Q(), q: "CANARY-NAME" })}`,
        w.QL.cookie,
      ).done;
      await waitFor(() => exportLines(logs).length === 1);
      expect(exportLines(logs)[0]).toMatchObject({
        result: "INTERRUPTED",
        errorCode: "ER_BAD",
        hasQ: true,
      });
      expect(logs.lines.join("\n")).not.toContain("CANARY");
    } finally {
      logs.stop();
      await close();
    }
  });
});

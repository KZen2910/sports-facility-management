import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Prisma } from "../../generated/prisma/client";
import { type LogEntry, captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  TWO_NEW,
  confirmReq,
  courtRow,
  fOk,
  importApp,
  importWorld,
  previewId,
  previewReq,
  priceRows,
  resetVenue,
} from "../../../test/importFixtures";
import { bombSheetFile, makeFile } from "../../../test/importXlsx";
import { cleanupVenueData, createSport } from "../../../test/venueFixtures";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import { createImportLock } from "./imports.lock";
import { previewStore } from "./imports.store";

// excel-import TC-J06..J09 (Int): đúng một dòng log excel_import cho mỗi lần, không có nội dung ô.

let w: ImportWorld;
let canarySport: { id: number; name: string };
const CANARY = ["CANARY-COURT-77", "CANARY-SPORT-77", "CANARY-FILE-77", "987000"];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
  canarySport = await createSport({ name: "QA CANARY-SPORT-77" });
});
beforeEach(async () => {
  previewStore.reset();
  await resetVenue(w.venue, w.pick.id);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const importLines = (entries: LogEntry[]) => entries.filter((e) => e.event === "excel_import");

describe("excel-import TC-J06: một dòng log, đủ trường", () => {
  it("xem trước OK và xác nhận OK mỗi lần đúng một dòng", async () => {
    const logs = captureLogs();
    const id = await previewId(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    const afterPreview = importLines(logs.entries());
    expect(afterPreview).toHaveLength(1);
    expect(afterPreview[0]).toMatchObject({
      event: "excel_import",
      phase: "preview",
      userId: w.QL.user.id,
      venueId: w.venue.id,
      courtRows: 1,
      priceRows: 28,
      errorRows: 0,
      result: "OK",
    });
    expect(afterPreview[0]?.bytes).toBeGreaterThan(0);
    expect(typeof afterPreview[0]?.ms).toBe("number");
    await confirmReq(w.QL.cookie, { previewId: id });
    logs.stop();
    const lines = importLines(logs.entries());
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({
      phase: "confirm",
      userId: w.QL.user.id,
      venueId: w.venue.id,
      courtsCreated: 1,
      courtsReplaced: 2,
      rulesWritten: 28,
      result: "OK",
    });
    expect(lines[1]?.ms).toBeGreaterThanOrEqual(0);
  });
});

describe("excel-import TC-J07: không có nội dung ô, tên file, previewId trong log", () => {
  it("preview OK, preview lỗi dòng, confirm, lỗi cấp file", async () => {
    const logs = captureLogs();
    const headers = {
      "Content-Disposition": 'attachment; filename="CANARY-FILE-77.xlsx"',
      "X-File-Name": "CANARY-FILE-77.xlsx",
    };
    const send = (file: Uint8Array | Buffer, type = XLSX_MIME) =>
      request(app)
        .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
        .set("Cookie", w.QL.cookie)
        .set("Content-Type", type)
        .set(headers)
        .send(Buffer.from(file));
    const good = makeFile({
      courts: [courtRow("CANARY-COURT-77", canarySport.name)],
      prices: priceRows("CANARY-COURT-77", [["06:00", "23:00", 987000]], [1]),
    });
    const ok = await send(good);
    expect(ok.status).toBe(200);
    const id = ok.body.data.previewId as string;
    const bad = await send(
      makeFile({
        courts: [courtRow("CANARY-COURT-77", "CANARY-SPORT-NOPE")],
        prices: [["CANARY-COURT-77", "Thứ 2", "06:00", "07:00", 987001]],
      }),
    );
    expect(bad.body.data.errors.length).toBeGreaterThan(0);
    await send(Buffer.from("CANARY-COURT-77"), "text/csv");
    await send(bombSheetFile(2));
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(410);
    logs.stop();
    const all = logs.lines.join("\n");
    for (const needle of [...CANARY, id, "NOPE"]) {
      expect(all.includes(needle), `log chứa ${needle}`).toBe(false);
    }
    expect(importLines(logs.entries()).length).toBeGreaterThanOrEqual(5);
  });
});

describe("excel-import TC-J08, J09: result đúng và lỗi 500 không lộ", () => {
  it("TC-J08: mỗi tình huống một result", async () => {
    const results: string[] = [];
    const logs = captureLogs();
    const lastResult = () => importLines(logs.entries()).at(-1)?.result as string;
    const record = () => results.push(lastResult());

    const ok = fOk(w.pick.name);
    const id = await previewId(w.QL.cookie, w.venue.id, ok);
    record(); // OK
    await previewReq(
      w.QL.cookie,
      w.venue.id,
      makeFile({ courts: [], prices: [["Sân 1", "Thứ 2", "06:00", "07:00", 5000]] }),
    );
    record(); // ROW_ERRORS
    await previewReq(
      w.QL.cookie,
      w.venue.id,
      makeFile({ courts: [courtRow("Sân 1", w.pick.name)], prices: [] }),
    );
    record(); // NO_CHANGES
    await previewReq(w.QL.cookie, w.venue.id, Buffer.from("a,b"));
    record(); // NOT_XLSX
    await previewReq(w.QL.cookie, w.venue.id, Buffer.alloc(2 * 1024 * 1024, 1));
    record(); // TOO_LARGE
    await previewReq(w.QL.cookie, w.venue.id, Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    record(); // UNREADABLE
    await previewReq(w.QL.cookie, w.venue.id, makeFile({}));
    record(); // TEMPLATE_MISMATCH
    await previewReq(
      w.QL.cookie,
      w.venue.id,
      makeFile({
        courts: Array.from({ length: 51 }, (_, i) => courtRow(`S ${i}`, w.pick.name)),
        prices: [],
      }),
    );
    record(); // TOO_MANY_ROWS
    await previewReq(w.QL.cookie, w.venue.id, makeFile({ courts: [], prices: [] }));
    record(); // EMPTY
    await previewReq(w.QL.cookie, w.venue.id, bombSheetFile(12), importApp({ timeoutMs: 1 }));
    record(); // TIMEOUT
    await prisma.court.create({ data: { venueId: w.venue.id, name: "Sân 3", sportId: w.pick.id } });
    await confirmReq(w.QL.cookie, { previewId: id });
    record(); // STALE
    await confirmReq(w.QL.cookie, { previewId: id });
    record(); // EXPIRED
    const lock = createImportLock(0);
    await previewReq(w.QL.cookie, w.venue.id, ok, importApp({ lock }));
    // BUSY: trần 0 → 503 trước controller nên không có dòng log của controller; xác nhận bằng confirm
    // đang chạy (IMPORT_IN_PROGRESS) ở test song song. Ở đây kiểm 503 bằng P2028.
    await resetVenue(w.venue, w.pick.id);
    const id2 = await previewId(w.QL.cookie, w.venue.id, ok);
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("x", { code: "P2028", clientVersion: "t" }),
    );
    await confirmReq(w.QL.cookie, { previewId: id2 });
    record(); // BUSY
    vi.restoreAllMocks();
    vi.spyOn(prisma.venue, "findUnique").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("CANARY-COURT-77", {
        code: "P2002",
        clientVersion: "t",
      }),
    );
    await previewReq(w.QL.cookie, w.venue.id, ok);
    record(); // ERROR
    logs.stop();
    expect(results).toEqual([
      "OK",
      "ROW_ERRORS",
      "NO_CHANGES",
      "NOT_XLSX",
      "TOO_LARGE",
      "UNREADABLE",
      "TEMPLATE_MISMATCH",
      "TOO_MANY_ROWS",
      "EMPTY",
      "TIMEOUT",
      "STALE",
      "EXPIRED",
      "BUSY",
      "ERROR",
    ]);
    for (const line of importLines(logs.entries())) {
      expect(typeof line.ms).toBe("number");
      expect(line.ms as number).toBeGreaterThanOrEqual(0);
    }
  });

  it("TC-J09: lỗi 500 (có canary trong message) → JSON chung, log result ERROR, không canary", async () => {
    vi.spyOn(prisma.venue, "findUnique").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("SELECT CANARY-COURT-77 FROM x", {
        code: "P2002",
        clientVersion: "t",
      }),
    );
    const logs = captureLogs();
    const res = await previewReq(w.QL.cookie, w.venue.id, fOk(w.pick.name));
    logs.stop();
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toMatch(/CANARY|stack|SELECT/);
    expect(importLines(logs.entries()).at(-1)?.result).toBe("ERROR");
    expect(logs.lines.join("\n")).not.toContain("CANARY");
  });

  it("dựng sẵn: dữ liệu giá mẫu dùng TWO_NEW", () => {
    expect(TWO_NEW).toHaveLength(2);
  });
});

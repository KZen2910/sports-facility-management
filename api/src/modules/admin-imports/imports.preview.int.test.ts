import { deleteBookings } from "../../../test/bookingCleanup";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import {
  type ImportWorld,
  DAY_LABEL,
  TWO,
  TWO_NEW,
  confirmReq,
  courtRow,
  emptyVenue,
  fOk,
  importApp,
  importWorld,
  previewReq,
  priceRows,
  resetVenue,
  templateReq,
  venueSnapshot,
} from "../../../test/importFixtures";
import { bombSheetFile, makeFile, makeXlsx, paddedFile, textOf } from "../../../test/importXlsx";
import { createBookingRow, cleanupVenueData, vnTime } from "../../../test/venueFixtures";
import { loadWorkbook, sheetRows } from "../../../test/xlsx";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import { createImportLock } from "./imports.lock";
import { previewStore } from "./imports.store";

// excel-import TC-G01..G16 (Int): tải mẫu và xem trước qua HTTP.

let w: ImportWorld;
const MIB = 1024 * 1024;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ok = () => fOk(w.pick.name);
const preview = (file: Uint8Array | Buffer, venueId: number = w.venue.id, cookie = w.QL.cookie) =>
  previewReq(cookie, venueId, file);

describe("excel-import TC-G01, G09, G10, G11: xem trước không ghi gì", () => {
  it("F-OK: 200 đúng hình dạng, DB không đổi, previewId 22 ký tự, hết hạn sau 30 phút", async () => {
    const before = await venueSnapshot(w.venue.id);
    const t0 = Date.now();
    const res = await preview(ok());
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.previewId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Date.parse(d.expiresAt) - t0).toBeGreaterThan(30 * 60_000 - 5_000);
    expect(Date.parse(d.expiresAt) - t0).toBeLessThan(30 * 60_000 + 5_000);
    expect(d.summary).toEqual({
      courtsCreated: 1,
      courtsReplaced: 2,
      rulesWritten: 28,
      courtsUnchanged: 1,
      errorCount: 0,
      warningCount: expect.any(Number),
    });
    expect(d.courts.map((c: { name: string; status: string }) => [c.name, c.status])).toEqual([
      ["Sân 1", "REPLACE"],
      ["Sân 2", "UNCHANGED"],
      ["Sân 3", "NEW"],
    ]);
    expect(d.venue).toMatchObject({ id: w.venue.id, openTime: "06:00", closeTime: "23:00" });
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
  });

  it("TC-G09: nạp lại chính file mẫu → không thay đổi, previewId null, log NO_CHANGES", async () => {
    const tpl = await templateReq(w.QL.cookie, w.venue.id);
    expect(tpl.status).toBe(200);
    const logs = captureLogs();
    const res = await preview(tpl.body as Buffer);
    logs.stop();
    expect(res.status).toBe(200);
    expect(res.body.data.previewId).toBeNull();
    expect(res.body.data.errors).toEqual([]);
    expect(res.body.data.summary).toMatchObject({
      courtsCreated: 0,
      courtsReplaced: 0,
      rulesWritten: 0,
      courtsUnchanged: 2,
    });
    const line = logs.entries().find((e) => e.event === "excel_import");
    expect(line?.result).toBe("NO_CHANGES");
  });

  it("TC-G10: tải file thứ hai thì bản trước bị xoá", async () => {
    const id1 = (await preview(ok())).body.data.previewId as string;
    const id2 = (await preview(ok())).body.data.previewId as string;
    expect(id1).not.toBe(id2);
    expect((await confirmReq(w.QL.cookie, { previewId: id1 })).status).toBe(410);
    expect((await confirmReq(w.QL.cookie, { previewId: id2 })).status).toBe(200);
  });

  it("TC-G11: cụm ngừng hoạt động vẫn xem trước được, có cảnh báo VENUE_INACTIVE", async () => {
    await prisma.venue.update({ where: { id: w.venue.id }, data: { isActive: false } });
    const res = await preview(ok());
    expect(res.status).toBe(200);
    expect(res.body.data.previewId).not.toBeNull();
    expect(res.body.data.warnings.map((x: { code: string }) => x.code)).toContain("VENUE_INACTIVE");
  });
});

describe("excel-import TC-G02, G03, G12: tải mẫu", () => {
  it("TC-G02: header đúng, Content-Length thật, mở lại được bằng exceljs", async () => {
    const res = await templateReq(w.QL.cookie, w.venue.id);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe(XLSX_MIME);
    expect(res.headers["content-disposition"]).toBe(
      `attachment; filename="mau-nhap_${w.venue.slug}.xlsx"; filename*=UTF-8''mau-nhap_${w.venue.slug}.xlsx`,
    );
    expect(res.headers["cache-control"]).toBe("no-store, no-transform");
    const body = res.body as Buffer;
    expect(Number(res.headers["content-length"])).toBe(body.length);
    const wb = await loadWorkbook(body);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["Hướng dẫn", "Sân con", "Bảng giá"]);
    expect(
      sheetRows(wb, "Sân con")
        .slice(1)
        .map((r) => r[0]),
    ).toEqual(["Sân 1", "Sân 2"]);
    expect(sheetRows(wb, "Bảng giá")).toHaveLength(1 + 21 + 14);
  });

  it("TC-G03: venueId không tồn tại → 404; sai định dạng → 400 (preview không đọc body)", async () => {
    const t = await templateReq(w.QL.cookie, 999999);
    expect(t.status).toBe(404);
    expect(t.body.error).toEqual({ code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" });
    expect((await preview(ok(), 999999)).status).toBe(404);
    for (const bad of ["0", "-1", "abc", "1.5", "99999999999", "1e3"]) {
      expect((await templateReq(w.QL.cookie, bad)).status, bad).toBe(400);
      const p = await previewReq(w.QL.cookie, bad, ok());
      expect(p.status, bad).toBe(400);
      expect(p.body.error.code).toBe("BAD_REQUEST");
    }
  });

  it("TC-G12: tải mẫu → sửa 1 giá bằng exceljs → xem trước: thay 1 sân con", async () => {
    const tpl = (await templateReq(w.QL.cookie, w.venue.id)).body as Buffer;
    const wb = await loadWorkbook(tpl);
    const sheet = wb.getWorksheet("Bảng giá");
    if (!sheet) throw new Error("thiếu sheet");
    sheet.getCell("E2").value = 777_000;
    const edited = Buffer.from(await wb.xlsx.writeBuffer());
    const res = await preview(edited);
    expect(res.status).toBe(200);
    expect(res.body.data.errors).toEqual([]);
    expect(res.body.data.summary).toMatchObject({
      courtsCreated: 0,
      courtsReplaced: 1,
      rulesWritten: 21,
      courtsUnchanged: 1,
    });
    const s1 = res.body.data.courts.find((c: { name: string }) => c.name === "Sân 1");
    expect(s1).toMatchObject({ ruleCountBefore: 21, ruleCountAfter: 21 });
  });
});

describe("excel-import TC-G04: biên 1 MiB", () => {
  it("đúng 1.048.576 byte → nhận; +1 → 413; Content-Length khai 2 MB / 5 MB → 413", async () => {
    const exact = paddedFile(MIB, { courts: [courtRow("Sân 3", w.pick.name)] });
    expect(exact.length).toBe(MIB);
    expect((await preview(exact)).status).toBe(200);
    const plusOne = paddedFile(MIB + 1, { courts: [courtRow("Sân 3", w.pick.name)] });
    const res = await preview(plusOne);
    expect(res.status).toBe(413);
    expect(res.body.error).toEqual({
      code: "IMPORT_FILE_TOO_LARGE",
      message: "File quá lớn (tối đa 1 MB)",
    });
    for (const mb of [2, 5]) {
      const big = await preview(Buffer.alloc(mb * MIB, 7));
      expect(big.status).toBe(413);
      expect(big.body.error.code).toBe("IMPORT_FILE_TOO_LARGE");
    }
  });

  it("chunked không Content-Length 2 MB → 413, không ghi đĩa", async () => {
    const tmp = readdirSync(os.tmpdir()).length;
    const server = await listen(importApp());
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: server.port,
            path: `/api/admin/imports/venues/${w.venue.id}/preview`,
            method: "POST",
            headers: {
              "Content-Type": XLSX_MIME,
              "Transfer-Encoding": "chunked",
              Cookie: w.QL.cookie,
            },
          },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res.statusCode ?? 0));
          },
        );
        req.on("error", reject);
        const chunk = Buffer.alloc(64 * 1024, 9);
        for (let i = 0; i < 32; i++) req.write(chunk);
        req.end();
      });
      expect(status).toBe(413);
    } finally {
      await server.close();
    }
    expect(readdirSync(os.tmpdir()).length).toBe(tmp);
  });
});

describe("excel-import TC-G05, G06: loại nội dung và nội dung sai", () => {
  it("Content-Type sai hoặc thiếu → 415 IMPORT_NOT_XLSX", async () => {
    const types = [
      "text/csv",
      "application/json",
      "application/octet-stream",
      "application/vnd.ms-excel",
      "application/vnd.ms-excel.sheet.macroEnabled.12",
      "multipart/form-data; boundary=x",
    ];
    for (const type of types) {
      const res = await request(app)
        .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
        .set("Cookie", w.QL.cookie)
        .set("Content-Type", type)
        .send(Buffer.from("a,b\n1,2"));
      expect(res.status, type).toBe(415);
      expect(res.body.error).toEqual({
        code: "IMPORT_NOT_XLSX",
        message: "Chỉ nhận file .xlsx theo mẫu",
      });
    }
    const none = await request(app)
      .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
      .set("Cookie", w.QL.cookie);
    expect(none.status).toBe(415);
  });

  it("MIME xlsx nhưng nội dung sai → đúng mã, câu tiếng Việt, không lộ mã kỹ thuật", async () => {
    const cases: [string, Uint8Array | Buffer, number, string][] = [
      ["CSV", textOf("Sân 1,Pickleball"), 415, "IMPORT_NOT_XLSX"],
      ["PNG", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 415, "IMPORT_NOT_XLSX"],
      ["xls (CFB)", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]), 422, "IMPORT_UNREADABLE"],
      [
        "zip hỏng",
        Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]),
        422,
        "IMPORT_UNREADABLE",
      ],
      ["chỉ Hướng dẫn", makeFile({}), 422, "IMPORT_TEMPLATE_MISMATCH"],
      ["hai sheet rỗng", makeFile({ courts: [], prices: [] }), 422, "IMPORT_EMPTY"],
      [
        "51 sân con",
        makeFile({
          courts: Array.from({ length: 51 }, (_, i) => courtRow(`Sân ${i + 1}`, w.pick.name)),
          prices: [],
        }),
        422,
        "IMPORT_TOO_MANY_ROWS",
      ],
      [
        "2.001 khung",
        makeFile({
          courts: [],
          prices: Array.from({ length: 2001 }, () => ["Sân 1", "Thứ 2", "06:00", "07:00", 100000]),
        }),
        422,
        "IMPORT_TOO_MANY_ROWS",
      ],
    ];
    for (const [label, file, status, code] of cases) {
      const res = await preview(file);
      expect(res.status, label).toBe(status);
      expect(res.body.error.code, label).toBe(code);
      expect(res.body.error.message, label).not.toMatch(/IMPORT_|HTTP|\b4\d\d\b/);
    }
  });
});

describe("excel-import TC-G07, G15, G16: file độc, hạn 10 giây, không ghi đĩa", () => {
  it("file độc → đúng mã, server vẫn phản hồi, không có file mới trong thư mục tạm", async () => {
    const tmp = readdirSync(os.tmpdir()).length;
    const cwd = readdirSync(process.cwd()).length;
    const xxe = makeXlsx({
      sheets: [{ name: "Sân con", rows: [["Tên sân con", "Môn"]] }],
      override: {
        "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&e;</t></is></c></row></sheetData></worksheet>`,
      },
    });
    const cases: [string, Uint8Array][] = [
      ["bom 30 MB giải nén", bombSheetFile(30)],
      ["XXE", xxe],
      [
        "đường dẫn ../",
        makeXlsx({
          sheets: [{ name: "Sân con", rows: [["Tên sân con", "Môn"]] }],
          extra: [{ name: "../../evil.txt", data: textOf("x") }],
        }),
      ],
      [
        "vbaProject.bin",
        makeXlsx({
          sheets: [{ name: "Sân con", rows: [["Tên sân con", "Môn"]] }],
          extra: [{ name: "xl/vbaProject.bin", data: textOf("x") }],
        }),
      ],
    ];
    for (const [label, file] of cases) {
      const res = await preview(file);
      expect([413, 415, 422], label).toContain(res.status);
      expect(JSON.stringify(res.body), label).not.toMatch(/root:|passwd/);
      const t0 = performance.now();
      const health = await request(app).get("/api/health");
      expect(health.status).toBe(200);
      expect(performance.now() - t0, label).toBeLessThan(500);
    }
    expect(readdirSync(os.tmpdir()).length).toBe(tmp);
    expect(readdirSync(process.cwd()).length).toBe(cwd);
  });

  it("TC-G15: quá hạn đọc → 422 IMPORT_UNREADABLE, khoá nhả, log TIMEOUT", async () => {
    const lock = createImportLock();
    const small = importApp({ lock, timeoutMs: 1 });
    const logs = captureLogs();
    const res = await previewReq(w.QL.cookie, w.venue.id, bombSheetFile(12), small);
    logs.stop();
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("IMPORT_UNREADABLE");
    expect(lock.size).toBe(0);
    expect(logs.entries().find((e) => e.event === "excel_import")?.result).toBe("TIMEOUT");
  });

  it("TC-G16: lỗi hay không, thư mục tạm không có file mới", async () => {
    const dir = mkdtempSync(`${os.tmpdir()}/imp-`);
    rmSync(dir, { recursive: true });
    const before = readdirSync(os.tmpdir()).sort();
    await preview(ok());
    await preview(Buffer.from("rác"));
    await preview(bombSheetFile(3));
    expect(readdirSync(os.tmpdir()).sort()).toEqual(before);
  });
});

describe("excel-import TC-G08, G13, G14: lỗi dòng, khoá theo cụm, đơn sắp tới", () => {
  it("TC-G08: lỗi dòng vẫn 200, previewId null, không lưu vào kho", async () => {
    const file = makeFile({
      courts: [],
      prices: [
        ["Sân 1", "Thứ 2", "06:00", "07:00", 5000],
        ["Sân 1", "Thứ 3", "17:15", "18:00", 200000],
        ["Sân 1", "Thứ 8", "06:00", "07:00", 200000],
        ["Sân 9", "Thứ 5", "06:00", "07:00", 200000],
      ],
    });
    const res = await preview(file);
    expect(res.status).toBe(200);
    expect(res.body.data.previewId).toBeNull();
    expect(res.body.data.expiresAt).toBeNull();
    expect(res.body.data.summary.errorCount).toBe(4);
    expect(res.body.data.errors[0]).toEqual({
      sheet: "Bảng giá",
      row: 2,
      column: "Giá mỗi giờ",
      message: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫",
    });
    expect(previewStore.size).toBe(0);
  });

  it("TC-G13: tên sân trùng ở cụm khác được khớp theo cụm", async () => {
    const other = await w.newVenue();
    await prisma.priceRule.deleteMany({ where: { courtId: other.c1.id } });
    const res = await preview(makeFile({ courts: [], prices: priceRows("Sân 1", TWO) }), other.id);
    expect(res.status).toBe(200);
    expect(res.body.data.courts.find((c: { name: string }) => c.name === "Sân 1")).toMatchObject({
      status: "REPLACE",
      ruleCountBefore: 0,
      ruleCountAfter: 14,
    });
    expect(await prisma.priceRule.count({ where: { courtId: w.venue.c1.id } })).toBe(21);
  });

  it("TC-G14: đếm đơn sắp tới: chỉ đơn chưa huỷ có giờ bắt đầu từ bây giờ", async () => {
    const user = w.KH.user.id;
    const court = w.venue.c1.id;
    const at = (d: number, h: number) => ({ startAt: vnTime(d, h), endAt: vnTime(d, h + 1) });
    const rows: [number, number, BookingStatus][] = [
      [1, 8, BookingStatus.PENDING],
      [1, 9, BookingStatus.CONFIRMED],
      [2, 8, BookingStatus.CONFIRMED],
      [2, 9, BookingStatus.PENDING],
      [3, 8, BookingStatus.CONFIRMED],
      [4, 8, BookingStatus.CANCELLED],
      [5, 8, BookingStatus.CANCELLED],
      [-3, 8, BookingStatus.CONFIRMED],
      [-4, 8, BookingStatus.CONFIRMED],
      [-5, 8, BookingStatus.CHECKED_IN],
    ];
    for (const [d, h, status] of rows) {
      await createBookingRow({ userId: user, courtId: court, ...at(d, h), status });
    }
    const res = await preview(ok());
    const warning = (res.body.data.warnings as { code: string; message: string }[]).find(
      (x) => x.code === "UPCOMING_BOOKINGS",
    );
    expect(warning?.message).toBe("Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt");
    await deleteBookings({ where: { courtId: court } });
  });

  it("cụm chưa có sân con: xem trước thêm sân mới", async () => {
    const v9 = await emptyVenue();
    const res = await preview(
      makeFile({
        courts: [courtRow("Sân A", w.pick.name)],
        prices: priceRows("Sân A", TWO_NEW, [1, 2]),
      }),
      v9.id,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({ courtsCreated: 1, rulesWritten: 4 });
    const a = res.body.data.courts[0];
    expect(a.days).toHaveLength(7);
    expect(DAY_LABEL.length).toBe(7);
  });
});

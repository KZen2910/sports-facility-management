import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  gather,
  hasZipEnd,
  loadWorkbook,
  memorySink,
  unzipParts,
  ValueType,
} from "../../../test/xlsx";
import {
  type Cell,
  type SheetData,
  SHEET_NAMES,
  dateCell,
  dateTimeCell,
  intCell,
  moneyCell,
  textCell,
} from "./exports.view";
import { Prisma } from "../../generated/prisma/client";
import {
  ExportAborted,
  assertArchiver,
  createXlsxWriter,
  writeSheet,
  writeXlsxToBuffer,
} from "./xlsxWriter";

// excel-export TC-C01..C12 (unit): ghi file vào bộ nhớ rồi đọc lại bằng XML thô và exceljs reader.

// Giá trị ô chữ đọc lại: chuỗi hoặc { richText: [{ text }] }
const textOf = (value: unknown): string =>
  typeof value === "string"
    ? value
    : ((value as { richText?: { text: string }[] } | null)?.richText ?? [])
        .map((r) => r.text)
        .join("");

const NOW = new Date("2026-12-05T03:00:00.000Z");

const POISON = [
  '=HYPERLINK("http://x.y","Bấm")',
  "+1+1",
  "-2+3",
  "@SUM(A1)",
  "\t=1",
  "\n=1",
  "\r=1",
  " =1",
  "=cmd|' /C calc'!A0",
  "'=1",
  "Nguyễn Văn Ẩn",
  'a<b>&"c" ]]>',
];

const sampleSheets = (): SheetData[] =>
  SHEET_NAMES.map((name, index) => ({
    name,
    columns: [
      { header: "Cột chữ", width: 30 },
      { header: "Số", width: 12 },
    ],
    rows:
      index === 5
        ? [
            ...POISON.map((p): { cells: Cell[] } => ({ cells: [textCell(p), intCell(7)] })),
            { cells: [textCell("Tổng"), moneyCell(new Prisma.Decimal(450000))], bold: true },
            { cells: [dateCell("2026-12-05"), dateTimeCell(new Date("2026-11-20T03:15:00.000Z"))] },
          ]
        : [{ cells: [textCell(`Dòng ${index}`), intCell(index)] }],
  }));

const writeWorkbook = async (sheets: SheetData[] = sampleSheets()) => {
  const { sink, bytes } = memorySink();
  const writer = createXlsxWriter(sink, NOW);
  const done = new Promise<void>((resolve) => sink.on("finish", resolve));
  for (const s of sheets) writeSheet(writer, s);
  await writer.finish(new AbortController().signal);
  await done;
  return bytes();
};

describe("excel-export TC-C01: 6 sheet, zip hợp lệ", () => {
  it("đúng 6 sheet đúng thứ tự, có central directory, CRC hợp lệ", async () => {
    const file = await writeWorkbook();
    expect(hasZipEnd(file)).toBe(true);
    const parts = await unzipParts(file);
    const names = [...(parts["xl/workbook.xml"] ?? "").matchAll(/<sheet [^>]*name="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(names).toEqual([...SHEET_NAMES]);
    const wb = await loadWorkbook(file);
    expect(wb.worksheets.map((w) => w.name)).toEqual([...SHEET_NAMES]);
  });
});

describe("excel-export TC-C02/C03: dòng đầu cố định, autofilter, in đậm", () => {
  it("mỗi sheet có pane frozen, autoFilter đúng số cột, cols có width; tiêu đề in đậm", async () => {
    const parts = await unzipParts(await writeWorkbook());
    for (let i = 1; i <= 6; i++) {
      const xml = parts[`xl/worksheets/sheet${i}.xml`] ?? "";
      expect(xml, `sheet${i}`).toMatch(/<pane [^>]*state="frozen"/);
      expect(xml).toMatch(/ySplit="1"/);
      expect(xml).toContain('<autoFilter ref="A1:B1"');
      expect(xml).toMatch(/<cols>.*width="30".*<\/cols>/);
    }
    const styles = parts["xl/styles.xml"] ?? "";
    expect(styles).toContain("<b/>");
    const wb = await loadWorkbook(await writeWorkbook());
    const ws = wb.getWorksheet("Danh sách đơn");
    expect(ws?.getRow(1).getCell(1).font?.bold).toBe(true);
    expect(ws?.getRow(2).getCell(1).font?.bold).toBeFalsy();
    expect(ws?.getRow(ws.rowCount - 1).getCell(1).font?.bold).toBe(true); // dòng "Tổng"
  });

  it("autofilter đủ 20 cột → A1:T1; sheet chỉ có tiêu đề vẫn có freeze + autofilter", async () => {
    const columns = Array.from({ length: 20 }, (_, i) => ({ header: `C${i}`, width: 10 }));
    const parts = await unzipParts(
      await writeWorkbook([{ name: "Danh sách đơn", columns, rows: [] }]),
    );
    const xml = parts["xl/worksheets/sheet1.xml"] ?? "";
    expect(xml).toContain('<autoFilter ref="A1:T1"');
    expect(xml).toMatch(/state="frozen"/);
  });
});

describe("excel-export TC-C04/C05/C06: không công thức, chuỗi độc là chữ nguyên văn", () => {
  it('không <f, t="str", hyperlink, externalLink, sharedStrings có nội dung', async () => {
    const parts = await unzipParts(await writeWorkbook());
    for (const [name, xml] of Object.entries(parts)) {
      expect(xml, name).not.toMatch(/<f[ >/]/);
      expect(xml, name).not.toContain('t="str"');
      expect(xml, name).not.toContain("<hyperlink");
      expect(xml, name).not.toContain('TargetMode="External"');
      expect(name).not.toMatch(/externalLink|vbaProject/);
      expect(xml, name).not.toContain("<definedName");
    }
    expect(parts["xl/sharedStrings.xml"] ?? "").not.toContain("<si>");
    const sheet = parts["xl/worksheets/sheet6.xml"] ?? "";
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain("http://x.y");
    expect(Object.keys(parts).some((n) => n.includes("worksheets/_rels"))).toBe(false);
  });

  it("đọc lại: mỗi chuỗi độc là ô chữ, giữ nguyên từng ký tự", async () => {
    const wb = await loadWorkbook(await writeWorkbook());
    const ws = wb.getWorksheet("Danh sách đơn");
    POISON.forEach((poison, i) => {
      const cell = ws?.getRow(i + 2).getCell(1);
      // exceljs reader đọc ô inlineStr có <r> thành RichText: vẫn là chữ (không công thức, không link)
      expect(cell?.type, poison).toBe(ValueType.RichText);
      // XML chuẩn hoá CR → LF khi đọc (exceljs không ghi &#13;): vẫn là chữ, đầu chuỗi vẫn là khoảng trắng
      expect(textOf(cell?.value), poison).toBe(
        poison.replaceAll(String.fromCharCode(13), String.fromCharCode(10)),
      );
    });
  });

  it('khoảng trắng đầu / cuối, Tab, LF được giữ nhờ xml:space="preserve"', async () => {
    const parts = await unzipParts(await writeWorkbook());
    const sheet = parts["xl/worksheets/sheet6.xml"] ?? "";
    expect(sheet).toMatch(/<t xml:space="preserve">\t=1<\/t>/);
    expect(sheet).toMatch(/<t xml:space="preserve"> =1<\/t>/);
  });

  it("& < > được escape trong XML", async () => {
    const parts = await unzipParts(await writeWorkbook());
    expect(parts["xl/worksheets/sheet6.xml"]).toContain("a&lt;b&gt;&amp;");
  });
});

describe("excel-export TC-C07: kiểu ô", () => {
  it("số t=n, numFmt tiền / ngày / ngày giờ, ngày là serial nguyên", async () => {
    const wb = await loadWorkbook(await writeWorkbook());
    const ws = wb.getWorksheet("Danh sách đơn");
    if (!ws) throw new Error("thiếu sheet");
    const total = ws.getRow(POISON.length + 2).getCell(2);
    expect(total.value).toBe(450000);
    expect(total.type).toBe(ValueType.Number);
    expect(total.numFmt).toBe('#,##0 "₫"');
    const last = ws.getRow(POISON.length + 3);
    expect(last.getCell(1).numFmt).toBe("dd/mm/yyyy");
    expect(last.getCell(1).type).toBe(ValueType.Date);
    expect((last.getCell(1).value as Date).toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(last.getCell(2).numFmt).toBe("dd/mm/yyyy hh:mm");
    // 03:15Z + 7 giờ = 10:15 "giờ VN" lưu như giờ UTC
    expect((last.getCell(2).value as Date).toISOString()).toBe("2026-11-20T10:15:00.000Z");

    const parts = await unzipParts(await writeWorkbook());
    const xml = parts["xl/worksheets/sheet6.xml"] ?? "";
    // ô ngày: giá trị serial nguyên (46361 = 2026-12-05)
    expect(xml).toMatch(/<v>46361<\/v>/);
  });
});

describe("excel-export TC-C08: UTF-8, ký tự điều khiển, ô quá dài", () => {
  it("giữ tiếng Việt NFC / NFD và emoji; bỏ ký tự điều khiển; cắt ở 32.767", async () => {
    const nfd = "Nguyễn Văn Ẩn".normalize("NFD");
    const control = `a\u0000b\u0008c${String.fromCharCode(0xfffe)}d${String.fromCharCode(0xffff)}e`;
    const long = "x".repeat(32_768);
    const sheets: SheetData[] = [
      {
        name: "Danh sách đơn",
        columns: [{ header: "A", width: 10 }],
        rows: [
          { cells: [textCell("Nguyễn Văn Ẩn")] },
          { cells: [textCell(nfd)] },
          { cells: [textCell("😀 ✓")] },
          { cells: [textCell(control)] },
          { cells: [textCell(long)] },
          { cells: [textCell("x".repeat(32_767))] },
        ],
      },
    ];
    const wb = await loadWorkbook(await writeWorkbook(sheets));
    const ws = wb.getWorksheet("Danh sách đơn");
    const at = (r: number) => textOf(ws?.getRow(r).getCell(1).value);
    expect(at(2)).toBe("Nguyễn Văn Ẩn");
    expect(at(3)).toBe(nfd);
    expect(at(4)).toBe("😀 ✓");
    expect(at(5)).toBe("abcde");
    expect(at(6).length).toBe(32_767);
    expect(at(7).length).toBe(32_767);
  });
});

describe("excel-export TC-C09: thuộc tính file", () => {
  it("creator = lastModifiedBy cố định, không email, không Company / Manager", async () => {
    const parts = await unzipParts(await writeWorkbook());
    const core = parts["docProps/core.xml"] ?? "";
    expect(core).toContain("<dc:creator>Sports Facility Management</dc:creator>");
    expect(core).toContain("<cp:lastModifiedBy>Sports Facility Management</cp:lastModifiedBy>");
    expect(core).toContain("2026-12-05T03:00:00");
    const app = parts["docProps/app.xml"] ?? "";
    expect(`${core}${app}`).not.toContain("@");
    expect(app).not.toMatch(/<Manager>[^<]+/);
    expect(app).not.toMatch(/<Company>[^<]+/);
  });
});

describe("excel-export TC-C10/C11: lỗi giữa chừng", () => {
  it("abort() không có central directory, huỷ đích đúng một lần", async () => {
    const out = new PassThrough();
    const got = gather(out).catch(() => Buffer.alloc(0));
    const writer = createXlsxWriter(out, NOW);
    const sheet = writer.addSheet([{ header: "A", width: 10 }], "Danh sách đơn");
    for (let i = 0; i < 2000; i++) sheet.addRow({ cells: [textCell(`dòng ${i} `.repeat(20))] });
    let destroyed = 0;
    out.on("close", () => destroyed++);
    writer.abort();
    writer.abort();
    const bytes = await got;
    expect(destroyed).toBe(1);
    expect(hasZipEnd(bytes)).toBe(false);
    await expect(unzipParts(bytes)).rejects.toThrow();
  });

  it("đích bị phá giữa chừng: không uncaughtException / unhandledRejection, finish() reject có kiểm soát", async () => {
    const seen: unknown[] = [];
    const onErr = (e: unknown) => seen.push(e);
    process.on("uncaughtException", onErr);
    process.on("unhandledRejection", onErr);
    try {
      const out = new PassThrough();
      out.resume();
      const writer = createXlsxWriter(out, NOW);
      const sheet = writer.addSheet([{ header: "A", width: 10 }], "Danh sách đơn");
      sheet.addRow({ cells: [textCell("a")] });
      out.destroy(new Error("socket reset"));
      await new Promise((r) => setTimeout(r, 30));
      let rejected = false;
      try {
        sheet.addRow({ cells: [textCell("b")] });
        sheet.commit();
        await writer.finish(new AbortController().signal);
      } catch {
        rejected = true;
      }
      await new Promise((r) => setTimeout(r, 50));
      expect(rejected).toBe(true);
      expect(seen).toEqual([]);
    } finally {
      process.off("uncaughtException", onErr);
      process.off("unhandledRejection", onErr);
    }
  });
});

describe("excel-export TC-C12: drained (backpressure)", () => {
  const needDrain = () => {
    const out = new PassThrough({ highWaterMark: 4 });
    const writer = createXlsxWriter(out, NOW);
    out.write("0123456789"); // vượt highWaterMark → writableNeedDrain
    expect(out.writableNeedDrain).toBe(true);
    return { out, writer };
  };

  it("chờ drain rồi tiếp tục; gỡ listener", async () => {
    const { out, writer } = needDrain();
    const before = { drain: out.listenerCount("drain"), close: out.listenerCount("close") };
    const ac = new AbortController();
    const p = writer.drained(ac.signal);
    expect(out.listenerCount("drain")).toBe(before.drain + 1);
    let settled = false;
    void p.then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(settled).toBe(false);
    out.resume();
    await p;
    expect(out.listenerCount("drain")).toBe(before.drain);
    expect(out.listenerCount("close")).toBe(before.close);
    writer.abort();
  });

  it("signal huỷ → ExportAborted đúng lý do, gỡ listener", async () => {
    const { out, writer } = needDrain();
    const before = out.listenerCount("drain");
    const ac = new AbortController();
    const p = writer.drained(ac.signal);
    ac.abort("TIMEOUT");
    await expect(p).rejects.toMatchObject({ name: "ExportAborted", reason: "TIMEOUT" });
    expect(out.listenerCount("drain")).toBe(before);
    writer.abort();
  });

  it("đích đóng khi đang chờ → reject", async () => {
    const { out, writer } = needDrain();
    const p = writer.drained(new AbortController().signal);
    out.destroy();
    await expect(p).rejects.toBeInstanceOf(ExportAborted);
  });

  it("signal đã huỷ từ trước → reject ngay", async () => {
    const out = new PassThrough();
    const writer = createXlsxWriter(out, NOW);
    const ac = new AbortController();
    ac.abort("CLIENT_CLOSED");
    await expect(writer.drained(ac.signal)).rejects.toMatchObject({ reason: "CLIENT_CLOSED" });
    writer.abort();
  });
});

describe("excel-export finish(signal): không treo khi đích không nhận", () => {
  // Đích không bao giờ đọc (highWaterMark nhỏ, không resume): zip không thể ghi xong
  const stuckWriter = () => {
    const out = new PassThrough({ highWaterMark: 16 });
    const writer = createXlsxWriter(out, NOW);
    const sheet = writer.addSheet([{ header: "A", width: 10 }], "Danh sách đơn");
    for (let i = 0; i < 500; i++) sheet.addRow({ cells: [textCell(`dòng ${i} `.repeat(30))] });
    sheet.commit();
    return { out, writer };
  };

  it("signal hết hạn → ném ExportAborted(TIMEOUT), phá đích, gỡ listener", async () => {
    const { out, writer } = stuckWriter();
    const ac = new AbortController();
    setTimeout(() => ac.abort("TIMEOUT"), 100);
    const t0 = Date.now();
    await expect(writer.finish(ac.signal)).rejects.toMatchObject({
      name: "ExportAborted",
      reason: "TIMEOUT",
    });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(out.destroyed).toBe(true);
  });

  it("đích đóng khi chưa ghi xong → ném ExportAborted(CLIENT_CLOSED)", async () => {
    const { out, writer } = stuckWriter();
    setTimeout(() => out.destroy(), 50);
    await expect(writer.finish(new AbortController().signal)).rejects.toBeInstanceOf(ExportAborted);
  });

  it("signal đã huỷ từ trước → ném ngay", async () => {
    const { writer } = stuckWriter();
    await expect(writer.finish(AbortSignal.abort("CLIENT_CLOSED"))).rejects.toMatchObject({
      reason: "CLIENT_CLOSED",
    });
  });
});

describe("excel-export assertArchiver: exceljs đổi thuộc tính nội bộ", () => {
  it("chấp nhận đối tượng có on() và abort()", () => {
    const zip = { on: () => zip, abort: () => {} };
    expect(assertArchiver(zip)).toBe(zip);
  });

  it.each([undefined, null, {}, { on: () => {} }, { abort: () => {} }, "zip"])(
    "%j → lỗi rõ ràng, không phải TypeError khó hiểu",
    (bad) => {
      expect(() => assertArchiver(bad)).toThrowError(/WorkbookWriter\.zip/);
    },
  );
});

// excel-import: mở rộng bộ ghi cho file mẫu (danh sách chọn, định dạng cột, ghi ra bộ đệm)
describe("excel-import: xlsxWriter mở rộng", () => {
  const build = (data: SheetData) => writeXlsxToBuffer((writer) => writeSheet(writer, data), NOW);

  it("dataValidations: một vùng cho mỗi cột, không có sqref chồng nhau (kể cả > 9 dòng)", async () => {
    const buf = await build({
      name: "S",
      columns: [{ header: "A", width: 10 }],
      rows: [],
      dataValidations: [{ column: 1, fromRow: 2, toRow: 51, formula: '"x,y"' }],
    });
    const xml = (await unzipParts(buf))["xl/worksheets/sheet1.xml"] ?? "";
    expect(xml.match(/<dataValidation /g)).toHaveLength(1);
    expect(xml).toContain('sqref="A2:A51"');
    expect(xml).toContain("<formula1>&quot;x,y&quot;</formula1>");
  });

  it("numFmt của cột áp cho ô chữ", async () => {
    const buf = await build({
      name: "S",
      columns: [{ header: "Giờ", width: 10, numFmt: "@" }],
      rows: [{ cells: [textCell("24:00")] }],
    });
    const parts = await unzipParts(buf);
    expect(parts["xl/styles.xml"]).toContain('numFmtId="49"');
    expect(parts["xl/worksheets/sheet1.xml"]).toContain('t="inlineStr"');
  });

  it("writeXlsxToBuffer trả file zip hoàn chỉnh; lỗi trong build được ném ra", async () => {
    const buf = await build({ name: "S", columns: [{ header: "A", width: 5 }], rows: [] });
    expect(hasZipEnd(buf)).toBe(true);
    await expect(
      writeXlsxToBuffer(() => {
        throw new Error("hỏng");
      }),
    ).rejects.toThrow("hỏng");
  });
});

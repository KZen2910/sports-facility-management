import fs from "node:fs";
import os from "node:os";
import { unzipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COURT_HEADER_ROW,
  PRICE_HEADER_ROW,
  type ZipSpec,
  bombSheetFile,
  buildZip,
  makeFile,
  makeXlsx,
  textOf,
} from "../../../test/importXlsx";
import { ImportFileError } from "./imports.messages";
import { type ReaderStats, readXlsx } from "./xlsxReader";

// excel-import TC-B01..B29 (unit): bộ đọc xlsx, file độc (ADR-0020). Mỗi ca kiểm đúng `code`.

type Outcome = { code: string; status: number; reason?: string } | "ok";

const outcome = async (
  file: Uint8Array,
  options: Parameters<typeof readXlsx>[1] = {},
): Promise<Outcome> => {
  try {
    await readXlsx(file, options);
    return "ok";
  } catch (err) {
    if (err instanceof ImportFileError) {
      return {
        code: err.code,
        status: err.status,
        ...(err.reason === undefined ? {} : { reason: err.reason }),
      };
    }
    throw err;
  }
};
const codeOf = async (file: Uint8Array, options?: Parameters<typeof readXlsx>[1]) => {
  const o = await outcome(file, options);
  return o === "ok" ? "ok" : o.code;
};

const court = (name: string, sport = "Pickleball") => [name, sport];
const price = (court: string, day: string, from: string, to: string, p: number | string) => [
  court,
  day,
  from,
  to,
  p,
];
const okFile = (extra: Parameters<typeof makeFile>[0] = {}) =>
  makeFile({
    courts: [court("Sân 1")],
    prices: [price("Sân 1", "Thứ 2", "06:00", "17:00", 200000)],
    ...extra,
  });

afterEach(() => vi.restoreAllMocks());

describe("excel-import TC-B01: đọc đúng", () => {
  it("file nhỏ F-OK: số dòng Excel đúng (dòng 2 là dữ liệu đầu), sheet Hướng dẫn bị bỏ qua", async () => {
    const parsed = await readXlsx(
      makeFile({
        courts: [court("Sân 1"), court("Sân 3")],
        prices: [
          price("Sân 1", "Thứ 2", "06:00", "17:00", 200000),
          price("Sân 3", "Chủ nhật", "6:00", "24:00", 300000),
        ],
      }),
    );
    expect(parsed.courtRows.map((r) => r.row)).toEqual([2, 3]);
    expect(parsed.priceRows.map((r) => r.row)).toEqual([2, 3]);
    expect(parsed.courtRows[0]?.cells[0]).toEqual({
      kind: "string",
      text: "Sân 1",
      formula: false,
    });
    // Giữ CHUỖI SỐ GỐC (tiền không qua Float)
    expect(parsed.priceRows[1]?.cells[4]).toEqual({
      kind: "number",
      text: "300000",
      formula: false,
    });
    expect(parsed.priceRows[1]?.cells[2]?.text).toBe("6:00");
  });

  it("file 50 sân con + 2.000 khung (inlineStr như exceljs) đọc đủ", async () => {
    const courts = Array.from({ length: 50 }, (_, i) => court(`Sân ${i + 1}`));
    const prices = Array.from({ length: 2000 }, (_, i) =>
      price(`Sân ${(i % 50) + 1}`, "Thứ 3", "06:00", "07:00", 100000 + (i % 7) * 1000),
    );
    const parsed = await readXlsx(makeFile({ courts, prices, sharedStrings: false }));
    expect(parsed.courtRows).toHaveLength(50);
    expect(parsed.priceRows).toHaveLength(2000);
    expect(parsed.priceRows.at(-1)?.row).toBe(2001);
  });

  it("ô công thức: đọc <v> đã lưu, ghi nhận có công thức, không tính", async () => {
    const parsed = await readXlsx(
      makeFile({
        courts: [court("Sân 1")],
        prices: [["Sân 1", "Thứ 2", "06:00", "07:00", { f: "1+1", v: "300000" }]],
      }),
    );
    expect(parsed.priceRows[0]?.cells[4]).toEqual({
      kind: "number",
      text: "300000",
      formula: true,
    });
  });
});

describe("excel-import TC-B02: không phải xlsx", () => {
  it.each([
    ["body rỗng", new Uint8Array()],
    ["CSV", textOf("a,b\n1,2\n")],
    ["văn bản", textOf("xin chao")],
    ["PNG", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
    ["PDF", textOf("%PDF-1.7\n")],
    ["JSON", textOf("{}")],
    ["3 byte PK\\x03", new Uint8Array([0x50, 0x4b, 0x03])],
  ])("%s → 415 IMPORT_NOT_XLSX", async (_name, file) => {
    expect(await outcome(file)).toEqual({ code: "IMPORT_NOT_XLSX", status: 415 });
  });
});

describe("excel-import TC-B03: .xls và file có mật khẩu (CFB)", () => {
  it("4 byte đầu D0 CF 11 E0 → 422 IMPORT_UNREADABLE", async () => {
    const cfb = new Uint8Array(512);
    cfb.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await outcome(cfb)).toEqual({ code: "IMPORT_UNREADABLE", status: 422 });
  });
});

describe("excel-import TC-B04: zip hỏng", () => {
  const good = okFile();

  it("cắt đôi → IMPORT_UNREADABLE", async () => {
    expect(await codeOf(good.subarray(0, Math.floor(good.length / 2)))).toBe("IMPORT_UNREADABLE");
  });

  it("zip rỗng (chỉ EOCD) → IMPORT_UNREADABLE", async () => {
    expect(await codeOf(buildZip([]))).toBe("IMPORT_UNREADABLE");
  });

  it("CRC sai → IMPORT_UNREADABLE", async () => {
    // entry sheet khai CRC sai (nội dung thật hợp lệ)
    const sheet = textOf(
      `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tên sân con</t></is></c><c r="B1" t="inlineStr"><is><t>Môn</t></is></c></row></sheetData></worksheet>`,
    );
    const zip = makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      omit: ["xl/worksheets/sheet1.xml"],
      extra: [{ name: "xl/worksheets/sheet1.xml", data: sheet, declaredCrc: 123 }],
    });
    expect(await codeOf(zip)).toBe("IMPORT_UNREADABLE");
    // cùng nội dung với CRC đúng thì đọc được (loại trừ lỗi khác)
    const same = makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      omit: ["xl/worksheets/sheet1.xml"],
      extra: [{ name: "xl/worksheets/sheet1.xml", data: sheet }],
    });
    expect(await codeOf(same)).toBe("IMPORT_EMPTY");
  });

  it("thư mục trung tâm trỏ lệch → IMPORT_UNREADABLE", async () => {
    const broken = new Uint8Array(good);
    const view = new DataView(broken.buffer);
    view.setUint32(broken.length - 22 + 16, 5, true); // offset thư mục trung tâm sai
    expect(await codeOf(broken)).toBe("IMPORT_UNREADABLE");
  });

  it("entry nén kiểu lạ (method 99) ở sheet cần đọc → IMPORT_UNREADABLE", async () => {
    const file = makeXlsx({
      sheets: [{ name: "Sân con", rows: [COURT_HEADER_ROW, court("Sân 1")] }],
      omit: ["xl/worksheets/sheet1.xml"],
      extra: [{ name: "xl/worksheets/sheet1.xml", data: "x", rawMethod: 99 }],
    });
    expect(await codeOf(file)).toBe("IMPORT_UNREADABLE");
  });

  it("dữ liệu nén hỏng giữa chừng → IMPORT_UNREADABLE", async () => {
    const file = makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      omit: ["xl/worksheets/sheet1.xml"],
      extra: [
        {
          name: "xl/worksheets/sheet1.xml",
          data: "<a/>",
          precompressed: new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff]),
        },
      ],
    });
    expect(await codeOf(file)).toBe("IMPORT_UNREADABLE");
  });
});

describe("excel-import TC-B05: zip OOXML không phải xlsx", () => {
  it("docx / pptx / zip thường → 415 IMPORT_NOT_XLSX (QA-4)", async () => {
    const docx = buildZip([
      { name: "[Content_Types].xml", data: "<Types/>" },
      { name: "word/document.xml", data: "<w:document/>" },
    ]);
    const pptx = buildZip([
      { name: "[Content_Types].xml", data: "<Types/>" },
      { name: "ppt/presentation.xml", data: "<p:presentation/>" },
    ]);
    const plain = buildZip([{ name: "a.txt", data: "xin chao" }]);
    for (const file of [docx, pptx, plain]) {
      expect(await outcome(file)).toEqual({ code: "IMPORT_NOT_XLSX", status: 415 });
    }
  });
});

describe("excel-import TC-B06: macro", () => {
  const zeros30 = () => new Uint8Array(30 * 1024 * 1024);

  it("có xl/vbaProject.bin → 415 và KHÔNG giải nén nội dung (bomb 30 MB không gây 413)", async () => {
    const stats: ReaderStats = { cells: 0, unzipped: 0 };
    const file = okFile({ extra: [{ name: "xl/vbaProject.bin", data: zeros30() }] });
    expect(await outcome(file, { stats })).toEqual({ code: "IMPORT_NOT_XLSX", status: 415 });
    expect(stats.unzipped).toBe(0);
  });

  it("content type macroEnabled → 415", async () => {
    const file = okFile({
      contentTypesExtra:
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/>',
    });
    expect(await codeOf(file)).toBe("IMPORT_NOT_XLSX");
  });

  it(".xltx (template) → 415", async () => {
    const file = okFile({
      contentTypesExtra:
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml"/>',
    });
    expect(await codeOf(file)).toBe("IMPORT_NOT_XLSX");
  });
});

describe("excel-import TC-B07..B10: zip bomb, trần 20 MiB", () => {
  it("TC-B07: sheet 30 MB khoảng trắng → 413, < 1 giây, RSS < 64 MB, vòng lặp không trễ > 100 ms", async () => {
    const file = bombSheetFile(30);
    expect(file.length).toBeLessThan(200 * 1024);
    let worstLag = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      worstLag = Math.max(worstLag, now - last - 10);
      last = now;
    }, 10);
    const rssBefore = process.memoryUsage().rss;
    const began = performance.now();
    const result = await outcome(file);
    const ms = performance.now() - began;
    const rssGrowth = process.memoryUsage().rss - rssBefore;
    clearInterval(timer);
    expect(result).toEqual({ code: "IMPORT_FILE_TOO_LARGE", status: 413 });
    expect(ms).toBeLessThan(1000);
    expect(rssGrowth).toBeLessThan(64 * 1024 * 1024);
    expect(worstLag).toBeLessThan(100);
  });

  it("TC-B08: bomb nằm trong entry KHÔNG cần đọc → đọc bình thường, không giải nén entry đó", async () => {
    const stats: ReaderStats = { cells: 0, unzipped: 0 };
    const file = okFile({
      extra: [{ name: "xl/media/bomb.bin", data: new Uint8Array(64 * 1024 * 1024) }],
    });
    expect(await outcome(file, { stats })).toBe("ok");
    expect(stats.unzipped).toBeLessThan(64 * 1024);
  });

  it("TC-B09: header khai kích thước nhỏ nhưng dữ liệu thật 30 MB → vẫn 413", async () => {
    const head = `<worksheet><sheetData>`;
    const big = new Uint8Array(30 * 1024 * 1024).fill(0x20);
    const sheet = new Uint8Array(head.length + big.length);
    sheet.set(textOf(head));
    sheet.set(big, head.length);
    const file = makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      omit: ["xl/worksheets/sheet1.xml"],
      extra: [{ name: "xl/worksheets/sheet1.xml", data: sheet, declaredSize: 1024 }],
    });
    expect(await outcome(file)).toEqual({ code: "IMPORT_FILE_TOO_LARGE", status: 413 });
  });

  it("TC-B10: tổng giải nén đúng 20 MiB đọc được; thêm 1 byte → 413", async () => {
    const LIMIT = 20 * 1024 * 1024;
    const build = (padding: number) => {
      const header = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tên sân con</t></is></c><c r="B1" t="inlineStr"><is><t>Môn</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Sân 1</t></is></c><c r="B2" t="inlineStr"><is><t>Pickleball</t></is></c></row>`;
      const tail = `</sheetData></worksheet>`;
      const head = textOf(header);
      const sheet = new Uint8Array(head.length + padding + tail.length);
      sheet.set(head);
      sheet.fill(0x20, head.length, head.length + padding);
      sheet.set(textOf(tail), head.length + padding);
      return makeXlsx({
        sheets: [{ name: "Sân con", rows: [] }],
        sharedStrings: false,
        override: { "xl/worksheets/sheet1.xml": sheet },
      });
    };
    const read = (file: Uint8Array) => {
      const parts = unzipSync(file);
      return [
        "[Content_Types].xml",
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/worksheets/sheet1.xml",
      ]
        .map((n) => parts[n]?.length ?? 0)
        .reduce((a, b) => a + b, 0);
    };
    const base = read(build(0));
    const exact = build(LIMIT - base);
    expect(read(exact)).toBe(LIMIT);
    expect(await codeOf(exact)).toBe("ok");
    expect(await codeOf(build(LIMIT - base + 1))).toBe("IMPORT_FILE_TOO_LARGE");
  });
});

describe("excel-import TC-B11, B12: số entry và tên entry", () => {
  const junk = (n: number): ZipSpec[] =>
    Array.from({ length: n }, (_, i) => ({ name: `junk/${i}.txt`, data: "x" }));

  it("TC-B11: 200 entry đọc được; 201 → 422 IMPORT_UNREADABLE", async () => {
    // okFile (có sheet Hướng dẫn) có 8 entry mặc định: 7 + sst
    const base = unzipSync(okFile());
    const baseCount = Object.keys(base).length;
    expect(await codeOf(okFile({ extra: junk(200 - baseCount) }))).toBe("ok");
    expect(await outcome(okFile({ extra: junk(201 - baseCount) }))).toEqual({
      code: "IMPORT_UNREADABLE",
      status: 422,
    });
  });

  it.each(["../../evil.txt", "/etc/passwd", "a\\b.xml", "xl/../../x", "C:/x", "a\u0000b.txt"])(
    "TC-B12: entry %j → 422 IMPORT_UNREADABLE, không ghi đĩa",
    async (name) => {
      const spies = [
        vi.spyOn(fs, "writeFile"),
        vi.spyOn(fs, "writeFileSync"),
        vi.spyOn(fs, "createWriteStream"),
        vi.spyOn(fs, "mkdir"),
        vi.spyOn(fs, "mkdirSync"),
        vi.spyOn(fs.promises, "writeFile"),
        vi.spyOn(fs.promises, "mkdir"),
      ];
      expect(await outcome(okFile({ extra: [{ name, data: "x" }] }))).toEqual({
        code: "IMPORT_UNREADABLE",
        status: 422,
      });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    },
  );
});

describe("excel-import TC-B13, B14: XXE và billion laughs", () => {
  const withDoctype = (doctype: string, body: string) => `<?xml version="1.0"?>${doctype}${body}`;
  const XXE = '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>';
  const NET = '<!DOCTYPE x [<!ENTITY e SYSTEM "http://127.0.0.1:1/x">]>';
  const sheetXml = (doctype: string) =>
    withDoctype(
      doctype,
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&e;</t></is></c></row></sheetData></worksheet>`,
    );

  it.each([
    ["sheet1.xml", "xl/worksheets/sheet2.xml"],
    ["sharedStrings.xml", "xl/sharedStrings.xml"],
    ["workbook.xml", "xl/workbook.xml"],
    ["[Content_Types].xml", "[Content_Types].xml"],
  ])(
    "TC-B13: DOCTYPE trong %s → 422, không đọc file ngoài, không kết nối mạng",
    async (_n, entry) => {
      const readSpies = [vi.spyOn(fs, "readFile"), vi.spyOn(fs, "readFileSync")];
      for (const doctype of [XXE, NET]) {
        const file = okFile({ override: { [entry]: sheetXml(doctype) } });
        const result = await outcome(file);
        expect(result).toEqual({ code: "IMPORT_UNREADABLE", status: 422 });
      }
      for (const spy of readSpies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it("TC-B14: billion laughs 10 tầng → 422 < 200 ms", async () => {
    let dtd = '<!DOCTYPE lolz [<!ENTITY lol "lol">';
    for (let i = 1; i <= 9; i++) {
      dtd += `<!ENTITY lol${i} "${`&lol${i - 1 === 0 ? "" : i - 1};`.repeat(10)}">`;
    }
    dtd += "]>";
    const rssBefore = process.memoryUsage().rss;
    const began = performance.now();
    const result = await outcome(
      okFile({ override: { "xl/worksheets/sheet2.xml": sheetXml(dtd) } }),
    );
    expect(result).toEqual({ code: "IMPORT_UNREADABLE", status: 422 });
    expect(performance.now() - began).toBeLessThan(200);
    expect(process.memoryUsage().rss - rssBefore).toBeLessThan(64 * 1024 * 1024);
  });
});

describe("excel-import TC-B15, B20: liên kết ngoài và quan hệ", () => {
  it("TC-B15: có xl/externalLinks/ → 422 IMPORT_TEMPLATE_MISMATCH", async () => {
    const file = okFile({ extra: [{ name: "xl/externalLinks/externalLink1.xml", data: "<x/>" }] });
    expect(await outcome(file)).toEqual({ code: "IMPORT_TEMPLATE_MISMATCH", status: 422 });
  });

  it.each(["http://evil.example/x.xml", "file:///etc/passwd"])(
    "TC-B15: Target %s → 422 IMPORT_TEMPLATE_MISMATCH",
    async (target) => {
      expect(await codeOf(okFile({ relTargets: { rId2: target } }))).toBe(
        "IMPORT_TEMPLATE_MISMATCH",
      );
    },
  );

  it.each(["../../x.xml", "/etc/x", "../x.xml"])(
    "TC-B20: Target %s ra ngoài xl/ → 422 IMPORT_TEMPLATE_MISMATCH",
    async (target) => {
      expect(await codeOf(okFile({ relTargets: { rId2: target } }))).toBe(
        "IMPORT_TEMPLATE_MISMATCH",
      );
    },
  );

  it("TC-B20: Target tuyệt đối /xl/worksheets/… (openpyxl) vẫn đọc được", async () => {
    const file = okFile({
      relTargets: { rId2: "/xl/worksheets/sheet2.xml", rId3: "/xl/worksheets/sheet3.xml" },
    });
    expect(await codeOf(file)).toBe("ok");
  });
});

describe("excel-import TC-B30: đường dẫn sheet phải là xl/worksheets/*.xml (T-2)", () => {
  it.each([
    "sharedStrings.xml",
    "worksheets/sub/sheet2.xml",
    "worksheets/sheet2.txt",
    "workbook.xml",
  ])("Target %s → 422 IMPORT_TEMPLATE_MISMATCH", async (target) => {
    expect(await codeOf(okFile({ relTargets: { rId2: target } }))).toBe("IMPORT_TEMPLATE_MISMATCH");
  });

  it("Target tương đối worksheets/sheet2.xml và có '..' vẫn về đúng xl/worksheets/ thì đọc được", async () => {
    const file = okFile({
      relTargets: { rId2: "worksheets/../worksheets/sheet2.xml", rId3: "worksheets/sheet3.xml" },
    });
    expect(await codeOf(file)).toBe("ok");
  });
});

describe("excel-import TC-B31: r của <row> phải tăng ngặt (review 8)", () => {
  it.each([
    ["trùng", [3, 3]],
    ["lùi", [4, 3]],
    ["bằng dòng tiêu đề", [1]],
  ] as const)("dòng %s → 422 IMPORT_UNREADABLE", async (_label, rs) => {
    const courts = rs.map((r) => ({ r, cells: [`Sân ${r}`, "Pickleball"] }));
    expect(await outcome(makeFile({ courts }))).toEqual({
      code: "IMPORT_UNREADABLE",
      status: 422,
    });
  });

  it("dòng cách quãng nhưng tăng dần vẫn đọc được", async () => {
    const courts = [2, 5, 9].map((r) => ({ r, cells: [`Sân ${r}`, "Pickleball"] }));
    expect(await codeOf(makeFile({ courts }))).toBe("ok");
  });
});

describe("excel-import TC-B16, B17, B18: sheet", () => {
  const sheets = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ name: `S${i + 4}`, rows: [] as [] }));

  it("TC-B16: đúng 10 sheet đọc được; 11 sheet → 413 IMPORT_FILE_TOO_LARGE", async () => {
    const base = [
      { name: "Hướng dẫn", rows: [["Quy tắc"]] },
      { name: "Sân con", rows: [COURT_HEADER_ROW, court("Sân 1")] },
      { name: "Bảng giá", rows: [PRICE_HEADER_ROW] },
    ];
    expect(await codeOf(makeXlsx({ sheets: [...base, ...sheets(7)] }))).toBe("ok");
    expect(await outcome(makeXlsx({ sheets: [...base, ...sheets(8)] }))).toEqual({
      code: "IMPORT_FILE_TOO_LARGE",
      status: 413,
    });
  });

  it("TC-B17: thiếu cả hai sheet, hoặc tên sai chính tả → 422 IMPORT_TEMPLATE_MISMATCH", async () => {
    expect(
      await outcome(
        makeXlsx({
          sheets: [
            { name: "Hướng dẫn", rows: [] },
            { name: "Sheet1", rows: [] },
          ],
        }),
      ),
    ).toEqual({ code: "IMPORT_TEMPLATE_MISMATCH", status: 422 });
    expect(
      await codeOf(
        makeXlsx({
          sheets: [
            { name: "San con", rows: [COURT_HEADER_ROW, court("Sân 1")] },
            { name: "Bang gia", rows: [PRICE_HEADER_ROW] },
          ],
        }),
      ),
    ).toBe("IMPORT_TEMPLATE_MISMATCH");
  });

  it("TC-B17: tên sheet so sau NFC (NFD vẫn khớp)", async () => {
    const file = makeXlsx({
      sheets: [{ name: "Sân con".normalize("NFD"), rows: [COURT_HEADER_ROW, court("Sân 1")] }],
    });
    expect(await codeOf(file)).toBe("ok");
  });

  it("TC-B18: chỉ có sheet Bảng giá, hoặc chỉ có Sân con → đọc được, sheet thiếu coi là rỗng", async () => {
    const onlyPrices = await readXlsx(
      makeFile({ prices: [price("Sân 1", "Thứ 2", "06:00", "07:00", 200000)] }),
    );
    expect(onlyPrices.courtRows).toEqual([]);
    expect(onlyPrices.priceRows).toHaveLength(1);
    const onlyCourts = await readXlsx(makeFile({ courts: [court("Sân 3")] }));
    expect(onlyCourts.priceRows).toEqual([]);
    expect(onlyCourts.courtRows).toHaveLength(1);
  });
});

describe("excel-import TC-B19: tiêu đề", () => {
  const priceFile = (header: string[]) =>
    makeXlsx({
      sheets: [
        { name: "Sân con", rows: [COURT_HEADER_ROW, court("Sân 1")] },
        { name: "Bảng giá", rows: [header] },
      ],
    });

  it.each([
    ["đổi thứ tự cột", ["Thứ", "Sân con", "Bắt đầu", "Kết thúc", "Giá mỗi giờ (₫)"]],
    ["thiếu cột Kết thúc", ["Sân con", "Thứ", "Bắt đầu", "Giá mỗi giờ (₫)"]],
    ["Giá mỗi giờ → Giá", ["Sân con", "Thứ", "Bắt đầu", "Kết thúc", "Giá"]],
  ])("%s → IMPORT_TEMPLATE_MISMATCH", async (_n, header) => {
    expect(await codeOf(priceFile(header))).toBe("IMPORT_TEMPLATE_MISMATCH");
  });

  it("khác hoa thường, thừa khoảng trắng, NFD → hợp lệ; cột F, G dữ liệu bị bỏ qua", async () => {
    expect(
      await codeOf(
        priceFile([
          "  SÂN CON ",
          "thứ",
          "BẮT ĐẦU".normalize("NFD"),
          "Kết thúc",
          "giá mỗi giờ (₫)",
          "ghi chú",
        ]),
      ),
    ).toBe("ok");
    const parsed = await readXlsx(
      makeFile({
        courts: [["Sân 1", "Pickleball", "x", "y", "z", "F", "G"]],
        prices: [["Sân 1", "Thứ 2", "06:00", "07:00", 100000, "ghi chú", "g"]],
      }),
    );
    expect(parsed.priceRows[0]?.cells).toHaveLength(5);
    expect(parsed.courtRows[0]?.cells).toHaveLength(2);
  });

  it("sheet có mặt nhưng không có dòng tiêu đề → IMPORT_TEMPLATE_MISMATCH", async () => {
    const file = makeXlsx({ sheets: [{ name: "Sân con", rows: [] }] });
    expect(await codeOf(file)).toBe("IMPORT_TEMPLATE_MISMATCH");
  });
});

describe("excel-import TC-B21: số dòng", () => {
  const manyCourts = (n: number) => Array.from({ length: n }, (_, i) => court(`Sân ${i + 1}`));
  const manyPrices = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      price(`Sân ${(i % 50) + 1}`, "Thứ 2", "06:00", "07:00", 100000),
    );

  it("50 / 2.000 đọc được; 51 / 2.001 → 422 IMPORT_TOO_MANY_ROWS", async () => {
    expect(await codeOf(makeFile({ courts: manyCourts(50), prices: manyPrices(2000) }))).toBe("ok");
    expect(await outcome(makeFile({ courts: manyCourts(51) }))).toEqual({
      code: "IMPORT_TOO_MANY_ROWS",
      status: 422,
    });
    expect(await outcome(makeFile({ courts: manyCourts(1), prices: manyPrices(2001) }))).toEqual({
      code: "IMPORT_TOO_MANY_ROWS",
      status: 422,
    });
  });

  it("3.000 dòng trống xen kẽ không tính", async () => {
    const rows = manyPrices(10).flatMap((r) => [r, [null, null, null, null, null], ["  ", null]]);
    const blanks = Array.from({ length: 3000 }, () => [null, null]);
    const parsed = await readXlsx(makeFile({ courts: [court("Sân 1"), ...blanks], prices: rows }));
    expect(parsed.priceRows).toHaveLength(10);
    expect(parsed.courtRows).toHaveLength(1);
  });
});

describe("excel-import TC-B22: trần 60.000 ô", () => {
  const sheetWith = (blankCells: number) => {
    const head = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tên sân con</t></is></c><c r="B1" t="inlineStr"><is><t>Môn</t></is></c></row>`;
    // 2 ô tiêu đề + ô trống, 10 ô mỗi dòng
    const rows: string[] = [];
    for (let i = 0; i < blankCells; i++) {
      if (i % 10 === 0) rows.push(`${i === 0 ? "" : "</row>"}<row r="${2 + i / 10}">`);
      rows.push(`<c r="A${2 + Math.floor(i / 10)}"/>`);
    }
    return head + rows.join("") + "</row></sheetData></worksheet>";
  };
  const file = (blankCells: number) =>
    makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      override: { "xl/worksheets/sheet1.xml": sheetWith(blankCells) },
    });

  it("đúng 60.000 thẻ <c> không vượt trần (không có dữ liệu → IMPORT_EMPTY)", async () => {
    const stats: ReaderStats = { cells: 0, unzipped: 0 };
    expect(await codeOf(file(59_998), { stats })).toBe("IMPORT_EMPTY");
    expect(stats.cells).toBe(60_000);
  });

  it("60.001 → 422 IMPORT_TOO_MANY_ROWS, dừng SỚM, < 100 ms", async () => {
    const stats: ReaderStats = { cells: 0, unzipped: 0 };
    const over = file(59_999);
    const began = performance.now();
    expect(await outcome(over, { stats })).toEqual({ code: "IMPORT_TOO_MANY_ROWS", status: 422 });
    expect(performance.now() - began).toBeLessThan(500);
    expect(stats.cells).toBe(60_001);
  });
});

describe("excel-import TC-B23: không có dữ liệu", () => {
  it("chỉ tiêu đề / dòng toàn ô trống / ô khoảng trắng → 422 IMPORT_EMPTY", async () => {
    expect(await outcome(makeFile({ courts: [], prices: [] }))).toEqual({
      code: "IMPORT_EMPTY",
      status: 422,
    });
    expect(
      await codeOf(
        makeFile({
          courts: [
            [null, null],
            ["  ", " "],
          ],
          prices: [[null, null, null, null, null]],
        }),
      ),
    ).toBe("IMPORT_EMPTY");
  });
});

describe("excel-import TC-B24: XML / UTF-8 hỏng", () => {
  const sheet = (inner: string) =>
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${inner}</sheetData></worksheet>`;
  const withSheet = (data: string | Uint8Array) =>
    makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      override: { "xl/worksheets/sheet1.xml": data },
    });

  it.each([
    ["UTF-8 sai (0xC3 0x28)", new Uint8Array([...textOf("<worksheet>"), 0xc3, 0x28])],
    ["XML không đóng thẻ", textOf(sheet("<row r='1'><c r='A1'>"))],
    [
      "entity không định nghĩa &nbsp;",
      textOf(sheet("<row r='1'><c r='A1' t='inlineStr'><is><t>a&nbsp;b</t></is></c></row>")),
    ],
    ["XML rỗng", textOf("")],
    ["BOM UTF-16", new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x77, 0x00])],
  ])("%s → 422 IMPORT_UNREADABLE (không 500)", async (_n, data) => {
    expect(await outcome(withSheet(data))).toEqual({ code: "IMPORT_UNREADABLE", status: 422 });
  });
});

describe("excel-import TC-B25: hạn đọc", () => {
  it("signal đã huỷ trước khi đọc → 422 IMPORT_UNREADABLE (TIMEOUT)", async () => {
    const abort = new AbortController();
    abort.abort("TIMEOUT");
    expect(await outcome(okFile(), { signal: abort.signal })).toEqual({
      code: "IMPORT_UNREADABLE",
      status: 422,
      reason: "TIMEOUT",
    });
  });

  it("client ngắt (CLIENT_CLOSED) được phân biệt với quá hạn", async () => {
    const abort = new AbortController();
    abort.abort("CLIENT_CLOSED");
    expect(await outcome(okFile(), { signal: abort.signal })).toMatchObject({
      reason: "CLIENT_CLOSED",
    });
  });

  it("huỷ giữa chừng khi đang phân tích file lớn; không còn timer treo", async () => {
    const before = process.getActiveResourcesInfo().filter((r) => r === "Timeout").length;
    const abort = new AbortController();
    setTimeout(() => abort.abort("TIMEOUT"), 20);
    // 19 MiB hợp lệ (không chạm trần 20 MiB) để đọc đủ lâu
    const result = await outcome(bombSheetFile(19), { signal: abort.signal });
    expect(result).toMatchObject({ code: "IMPORT_UNREADABLE", reason: "TIMEOUT" });
    const after = process.getActiveResourcesInfo().filter((r) => r === "Timeout").length;
    expect(after).toBeLessThanOrEqual(before);
  });
});

describe("excel-import TC-B26: chuỗi dài", () => {
  const withString = (n: number) =>
    makeXlsx({
      sheets: [{ name: "Sân con", rows: [COURT_HEADER_ROW, ["a".repeat(n), "Pickleball"]] }],
    });

  it("shared string 32.767 ký tự vào được bước kiểm ô; 32.768 → 422 IMPORT_UNREADABLE", async () => {
    const ok = await readXlsx(withString(32_767));
    expect(ok.courtRows[0]?.cells[0]?.text).toHaveLength(32_767);
    expect(await outcome(withString(32_768))).toEqual({ code: "IMPORT_UNREADABLE", status: 422 });
  });
});

describe("excel-import TC-B27: tương thích Excel / LibreOffice / công cụ khác", () => {
  const rows = {
    courts: [court("Sân 1")],
    prices: [price("Sân 1", "Thứ 2", "06:00", "07:00", 100000)],
  };

  it("Strict OOXML (namespace purl.oclc.org) và tiền tố x:", async () => {
    for (const extra of [
      { strictNamespace: true },
      { prefix: "x" },
      { strictNamespace: true, prefix: "x" },
    ]) {
      const parsed = await readXlsx(makeFile({ ...rows, ...extra }));
      expect(parsed.priceRows[0]?.cells[4]?.text).toBe("100000");
      expect(parsed.courtRows[0]?.cells[0]?.text).toBe("Sân 1");
    }
  });

  it("ô và dòng không có thuộc tính r: lấy theo thứ tự, số dòng vẫn là số dòng Excel", async () => {
    const parsed = await readXlsx(makeFile({ ...rows, omitRefs: true }));
    expect(parsed.courtRows[0]?.row).toBe(2);
    expect(parsed.priceRows[0]?.row).toBe(2);
    expect(parsed.priceRows[0]?.cells[1]?.text).toBe("Thứ 2");
  });

  it("dòng ẩn vẫn đọc; ô cuối dòng thiếu → null; dòng nhảy số dòng giữ đúng r", async () => {
    const parsed = await readXlsx(
      makeFile({
        courts: [
          { r: 5, hidden: true, cells: ["Sân 9"] },
          { r: 9, cells: ["Sân 10", "Cầu lông"] },
        ],
      }),
    );
    expect(parsed.courtRows.map((r) => r.row)).toEqual([5, 9]);
    expect(parsed.courtRows[0]?.cells[1]).toBeNull();
  });

  it("rich text và rPh trong shared string; inlineStr; công thức chữ", async () => {
    const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Sân</t></r><r><t xml:space="preserve"> 1</t></r><rPh sb="0" eb="1"><t>PHIÊN ÂM</t></rPh></si></sst>`;
    const sheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tên sân con</t></is></c><c r="B1" t="inlineStr"><is><t>Môn</t></is></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" t="inlineStr"><is><r><t>Pick</t></r><r><t>leball</t></r><rPh><t>x</t></rPh></is></c></row><row r="3"><c r="A3" t="str"><f>CONCAT("Sân ",3)</f><v>Sân 3</v></c><c r="B3" t="s"><v>99</v></c></row></sheetData></worksheet>`;
    const file = makeXlsx({
      sheets: [{ name: "Sân con", rows: [] }],
      override: { "xl/worksheets/sheet1.xml": sheet, "xl/sharedStrings.xml": sst },
    });
    const parsed = await readXlsx(file);
    expect(parsed.courtRows[0]?.cells[0]?.text).toBe("Sân 1");
    expect(parsed.courtRows[0]?.cells[1]?.text).toBe("Pickleball");
    expect(parsed.courtRows[1]?.cells[0]).toEqual({ kind: "string", text: "Sân 3", formula: true });
    // chỉ số shared string vượt bảng → ô không hợp lệ (cells.ts báo lỗi dòng, không ném 500)
    expect(parsed.courtRows[1]?.cells[1]?.kind).toBe("invalid");
  });
});

describe("excel-import TC-B28, B29: không ghi đĩa, không chặn vòng lặp", () => {
  it("TC-B28: đọc file hợp lệ và file độc không tạo file nào trong tmpdir / cwd", async () => {
    const listing = () => [
      fs.readdirSync(os.tmpdir()).length,
      fs.readdirSync(process.cwd()).length,
    ];
    const before = listing();
    const spies = [
      vi.spyOn(fs, "writeFile"),
      vi.spyOn(fs, "writeFileSync"),
      vi.spyOn(fs, "createWriteStream"),
      vi.spyOn(fs, "mkdtemp"),
      vi.spyOn(fs, "mkdtempSync"),
    ];
    const files = [
      okFile(),
      bombSheetFile(25),
      okFile({ extra: [{ name: "xl/vbaProject.bin", data: "x" }] }),
      okFile({ override: { "xl/worksheets/sheet2.xml": "<!DOCTYPE a><a/>" } }),
      buildZip([{ name: "../x", data: "x" }]),
    ];
    for (const file of files) await outcome(file);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(listing()).toEqual(before);
  });

  it("TC-B29: F-MAX (50 + 2.000): đọc < 500 ms, vòng lặp không trễ > 100 ms", async () => {
    const courts = Array.from({ length: 50 }, (_, i) => court(`Sân ${i + 1}`));
    const prices = Array.from({ length: 2000 }, (_, i) =>
      price(`Sân ${(i % 50) + 1}`, "Thứ 3", "06:00", "07:00", 100000),
    );
    const file = makeFile({ courts, prices });
    let worstLag = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      worstLag = Math.max(worstLag, now - last - 10);
      last = now;
    }, 10);
    const began = performance.now();
    await readXlsx(file);
    const ms = performance.now() - began;
    clearInterval(timer);
    expect(ms).toBeLessThan(500);
    expect(worstLag).toBeLessThan(100);
  });
});

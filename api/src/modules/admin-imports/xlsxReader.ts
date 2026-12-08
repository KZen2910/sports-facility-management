import { Inflate } from "fflate";
import { SaxesParser } from "saxes";
import {
  COURT_HEADERS,
  IMPORT_LIMITS,
  ImportFileError,
  PRICE_HEADERS,
  SHEET_COURTS,
  SHEET_PRICES,
} from "./imports.messages";

// NƠI DUY NHẤT import `fflate` và `saxes` (ADR-0020): đọc file .xlsx do Quản lý tải lên, TRONG BỘ
// NHỚ, có giới hạn. Không dùng exceljs để đọc (không giới hạn giải nén, bản stream ghi file tạm ra đĩa).
//
// Thứ tự kiểm, dừng ở lỗi cấp file đầu tiên (design excel-import 3.6):
//   4 byte đầu → thư mục trung tâm của zip (tối đa 200 entry, tên entry không có `..`, `\`, `/` đầu…)
//   → có xl/workbook.xml → không macro / liên kết ngoài → CHỈ giải nén 5 loại entry cần đọc, đếm byte
//   THẬT (không tin kích thước khai trong header), dừng ở 20 MiB → XML: từ chối DOCTYPE, tối đa 10
//   sheet, 60.000 ô → tiêu đề đúng mẫu → tối đa 50 / 2.000 dòng có dữ liệu.
// Không ghi đĩa, không tính công thức (chỉ đọc <v> Excel đã lưu), không đoán kiểu lạ: gặp gì không
// hiểu thì báo IMPORT_UNREADABLE. Phân tích theo khúc 256 KB, nhả vòng lặp sự kiện giữa các khúc và
// kiểm hạn (AbortSignal) để một file xấu không treo API.
//
// Zip đọc bằng thư mục trung tâm (central directory) thay vì Unzip streaming của fflate: biết hết tên,
// số entry, CRC và kích thước nén TRƯỚC khi giải nén bất cứ thứ gì, nên từ chối entry lạ mà không tốn
// bộ nhớ, và kiểm được CRC. fflate chỉ dùng để giải nén DEFLATE từng khúc 4 KB.

// ----- Kiểu kết quả -----

// Một ô đã đọc, chưa diễn giải (imports.cells.ts làm việc đó). `text` là chuỗi gốc: chuỗi chữ đã bỏ
// shared string, hoặc CHUỖI SỐ GỐC trong <v> (không parseFloat – tiền không qua Float).
export type RawCellKind = "string" | "number" | "boolean" | "error" | "date" | "invalid";
export type RawCell = {
  kind: RawCellKind;
  text: string | null;
  // Ô có <f> (công thức): chỉ ghi nhận, KHÔNG BAO GIỜ tính
  formula: boolean;
};
export type RawRow = {
  // Số dòng như Excel hiển thị (dòng tiêu đề là 1, dòng dữ liệu đầu là 2)
  row: number;
  cells: (RawCell | null)[];
};
export type ParsedFile = {
  courtRows: RawRow[];
  priceRows: RawRow[];
};

export type ReaderStats = { cells: number; unzipped: number };

export type ReadOptions = {
  // Hạn đọc (controller: 10 giây, client ngắt); huỷ → IMPORT_UNREADABLE
  signal?: AbortSignal;
  limits?: Partial<typeof IMPORT_LIMITS>;
  // Chỉ để test: số thẻ <c> đã xử lý (kiểm "dừng sớm")
  stats?: ReaderStats;
};

// ----- Tiện ích nhỏ -----

const unreadable = () => new ImportFileError("IMPORT_UNREADABLE");
const tooLarge = () => new ImportFileError("IMPORT_FILE_TOO_LARGE");
const mismatch = () => new ImportFileError("IMPORT_TEMPLATE_MISMATCH");

const hasPrefix = (b: Uint8Array, bytes: number[]): boolean =>
  b.length >= bytes.length && bytes.every((v, i) => b[i] === v);

const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];
const CFB = [0xd0, 0xcf, 0x11, 0xe0];

// Bỏ tiền tố namespace (`x:c` → `c`) để đọc cả Strict OOXML
const localName = (name: string): string => name.slice(name.indexOf(":") + 1);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crcUpdate = (crc: number, chunk: Uint8Array): number => {
  let c = crc;
  for (let i = 0; i < chunk.length; i++)
    c = (CRC_TABLE[(c ^ (chunk[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return c >>> 0;
};

const utf8 = new TextDecoder("utf-8");

// ----- Thư mục trung tâm của zip -----

type ZipEntry = {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  localOffset: number;
};

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

const readCentralDirectory = (buf: Uint8Array, maxEntries: number): ZipEntry[] => {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // EOCD nằm trong 22 + 65.535 byte cuối (chú thích zip dài tối đa 65.535)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw unreadable(); // zip cắt cụt / hỏng
  const total = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  // Zip64 (trường 0xFFFF / 0xFFFFFFFF) không cần cho file ≤ 1 MB
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw unreadable();
  if (total > maxEntries) throw unreadable();
  if (cdOffset + cdSize > eocd) throw unreadable();

  const entries: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== CENTRAL_SIGNATURE) throw unreadable();
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const compressedSize = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    if (p + 46 + nameLen + extraLen + commentLen > buf.length) throw unreadable();
    // Entry mã hoá (bit 0) hoặc kiểu nén lạ: không đọc được
    if (flags & 0x1) throw unreadable();
    const name = utf8.decode(buf.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name, method, crc, compressedSize, size, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
};

// Tên entry nguy hiểm (zip slip, đường dẫn tuyệt đối, ổ đĩa, ký tự điều khiển): từ chối cả file dù
// không ghi đĩa – file như vậy không phải do Excel / LibreOffice tạo ra
const isBadEntryName = (name: string): boolean =>
  name.includes("..") ||
  name.includes("\\") ||
  name.startsWith("/") ||
  /^[A-Za-z]:/.test(name) ||
  name.includes("\u0000");

// ----- Ngữ cảnh đọc: hạn, trần byte, nhả vòng lặp -----

type Context = {
  limits: typeof IMPORT_LIMITS;
  signal: AbortSignal | undefined;
  stats: ReaderStats | undefined;
  unzipped: number;
  lastYield: number;
  // Ném khi hết hạn / client ngắt; nhả vòng lặp nếu đã chạy quá lâu (≈ 15 ms)
  checkpoint: () => Promise<void>;
  check: () => void;
};

const makeContext = (options: ReadOptions): Context => {
  const limits = { ...IMPORT_LIMITS, ...options.limits };
  const { signal } = options;
  const ctx: Context = {
    limits,
    signal,
    stats: options.stats,
    unzipped: 0,
    lastYield: performance.now(),
    check: () => {
      if (signal?.aborted) {
        throw new ImportFileError(
          "IMPORT_UNREADABLE",
          signal.reason === "CLIENT_CLOSED" ? "CLIENT_CLOSED" : "TIMEOUT",
        );
      }
    },
    checkpoint: async () => {
      ctx.check();
      if (performance.now() - ctx.lastYield < 15) return;
      await new Promise<void>((resolve) => setImmediate(resolve));
      ctx.lastYield = performance.now();
      ctx.check();
    },
  };
  return ctx;
};

// ----- Giải nén một entry (có trần byte) -----

const LOCAL_SIGNATURE = 0x04034b50;

const inflateEntry = async (
  buf: Uint8Array,
  entry: ZipEntry,
  ctx: Context,
): Promise<Uint8Array[]> => {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const lh = entry.localOffset;
  if (lh + 30 > buf.length || view.getUint32(lh, true) !== LOCAL_SIGNATURE) throw unreadable();
  const start = lh + 30 + view.getUint16(lh + 26, true) + view.getUint16(lh + 28, true);
  const end = start + entry.compressedSize;
  if (end > buf.length) throw unreadable();
  const data = buf.subarray(start, end);

  const parts: Uint8Array[] = [];
  let size = 0;
  let crc = 0xffffffff;
  const take = (chunk: Uint8Array) => {
    size += chunk.length;
    ctx.unzipped += chunk.length;
    if (ctx.stats) ctx.stats.unzipped = ctx.unzipped;
    if (ctx.unzipped > ctx.limits.maxUnzippedBytes) throw tooLarge();
    crc = crcUpdate(crc, chunk);
    parts.push(chunk);
  };

  if (entry.method === 0) {
    // Lưu không nén: kích thước khai phải khớp byte thật
    if (entry.compressedSize !== entry.size) throw unreadable();
    take(data);
  } else if (entry.method === 8) {
    const inflate = new Inflate((chunk) => take(chunk));
    try {
      const step = ctx.limits.inflateChunkBytes;
      if (data.length === 0) throw unreadable();
      for (let i = 0; i < data.length; i += step) {
        inflate.push(data.subarray(i, i + step), i + step >= data.length);
        await ctx.checkpoint();
      }
    } catch (err) {
      if (err instanceof ImportFileError) throw err;
      throw unreadable(); // dữ liệu nén hỏng / cụt
    }
  } else {
    throw unreadable();
  }
  // Byte thật phải khớp kích thước và CRC khai trong thư mục trung tâm
  if (size !== entry.size || (crc ^ 0xffffffff) >>> 0 !== entry.crc) throw unreadable();
  return parts;
};

// ----- Phân tích XML theo khúc -----

type SaxHandlers = (parser: SaxesParser) => void;

// Từ chối DOCTYPE (XXE, billion laughs); lỗi XML → IMPORT_UNREADABLE; nhả vòng lặp giữa các khúc
const runXml = async (parts: Uint8Array[], setup: SaxHandlers, ctx: Context): Promise<void> => {
  const parser = new SaxesParser();
  parser.on("error", () => {
    throw unreadable();
  });
  parser.on("doctype", () => {
    throw unreadable();
  });
  setup(parser);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunk = ctx.limits.parseChunkBytes;
  try {
    for (const part of parts) {
      for (let i = 0; i < part.length; i += chunk) {
        parser.write(decoder.decode(part.subarray(i, i + chunk), { stream: true }));
        await ctx.checkpoint();
      }
    }
    const rest = decoder.decode();
    if (rest !== "") parser.write(rest);
    parser.close();
  } catch (err) {
    if (err instanceof ImportFileError) throw err;
    throw unreadable(); // UTF-8 sai, XML sai
  }
};

// ----- Từng phần của workbook -----

const checkContentTypes = (parts: Uint8Array[], ctx: Context): Promise<void> =>
  runXml(
    parts,
    (parser) => {
      parser.on("opentag", (tag) => {
        const type = tag.attributes["ContentType"];
        if (typeof type === "string" && /macroEnabled|vbaProject|\.template\./i.test(type)) {
          throw new ImportFileError("IMPORT_NOT_XLSX");
        }
      });
    },
    ctx,
  );

type SheetRef = { name: string; relId: string };

const readWorkbook = async (parts: Uint8Array[], ctx: Context): Promise<SheetRef[]> => {
  const sheets: SheetRef[] = [];
  await runXml(
    parts,
    (parser) => {
      parser.on("opentag", (tag) => {
        if (localName(tag.name) !== "sheet") return;
        if (sheets.length >= ctx.limits.maxSheets) throw tooLarge();
        const relKey = Object.keys(tag.attributes).find((k) => localName(k) === "id") ?? "";
        sheets.push({
          name: (tag.attributes["name"] ?? "").normalize("NFC"),
          relId: tag.attributes[relKey] ?? "",
        });
      });
    },
    ctx,
  );
  return sheets;
};

// Target của quan hệ → đường dẫn trong zip. Ra ngoài `xl/`, địa chỉ ngoài (http:, file:) hoặc
// TargetMode="External" → sai mẫu
const resolveTarget = (target: string): string => {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) throw mismatch();
  const joined = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const out: string[] = [];
  for (const seg of joined.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.pop() === undefined) throw mismatch();
    } else out.push(seg);
  }
  const path = out.join("/");
  if (!path.startsWith("xl/")) throw mismatch();
  return path;
};

// Chỉ nhận sheet nằm ở xl/worksheets/*.xml (không đọc entry lạ như sharedStrings, workbook... làm sheet)
const WORKSHEET_PATH = /^xl\/worksheets\/[^/]+\.xml$/;

const readRelationships = async (
  parts: Uint8Array[],
  ctx: Context,
): Promise<Map<string, string>> => {
  const targets = new Map<string, string>();
  await runXml(
    parts,
    (parser) => {
      parser.on("opentag", (tag) => {
        if (localName(tag.name) !== "Relationship") return;
        if (tag.attributes["TargetMode"]?.toLowerCase() === "external") throw mismatch();
        targets.set(tag.attributes["Id"] ?? "", resolveTarget(tag.attributes["Target"] ?? ""));
      });
    },
    ctx,
  );
  return targets;
};

// Mọi <si>: ghép các <t> (bỏ <rPh> – phiên âm), kể cả rich text (<r><t>)
const readSharedStrings = async (parts: Uint8Array[], ctx: Context): Promise<string[]> => {
  const strings: string[] = [];
  let inSi = false;
  let inT = false;
  let phonetic = 0;
  let current = "";
  await runXml(
    parts,
    (parser) => {
      parser.on("opentag", (tag) => {
        const name = localName(tag.name);
        if (name === "si") {
          inSi = true;
          current = "";
        } else if (inSi && name === "rPh") phonetic++;
        else if (inSi && name === "t" && phonetic === 0) inT = true;
      });
      parser.on("text", (text) => {
        if (inT) {
          current += text;
          if (current.length > ctx.limits.maxSharedStringChars) throw unreadable();
        }
      });
      parser.on("closetag", (tag) => {
        const name = localName(tag.name);
        if (name === "t") inT = false;
        else if (name === "rPh") phonetic = Math.max(0, phonetic - 1);
        else if (name === "si") {
          strings.push(current);
          inSi = false;
        }
      });
    },
    ctx,
  );
  return strings;
};

// "B12" → 2 (cột 1-based); không đúng dạng → null
const columnOf = (ref: string): number | null => {
  const match = /^([A-Z]{1,3})\d*$/.exec(ref);
  if (!match) return null;
  let col = 0;
  for (const ch of match[1] ?? "") col = col * 26 + (ch.charCodeAt(0) - 64);
  return col;
};

const MAX_EXCEL_ROW = 1_048_576;

// Số dòng của thẻ <row>: phải là số 1..1.048.576 và TĂNG NGẶT so với dòng trước (Excel luôn ghi theo
// thứ tự); trùng / lùi → file lạ. Thiếu `r` thì lấy dòng kế tiếp.
const nextRowNumber = (r: string | undefined, previous: number): number => {
  const n = r === undefined ? previous + 1 : /^\d+$/.test(r) ? Number(r) : 0;
  if (n < 1 || n > MAX_EXCEL_ROW || n <= previous) throw unreadable();
  return n;
};

type SheetResult = { header: (string | null)[]; rows: RawRow[] };

const isBlankCell = (cell: RawCell | null | undefined): boolean => {
  if (!cell) return true;
  if (cell.kind === "string") return (cell.text ?? "").trim() === "";
  return !cell.formula && cell.text === null;
};

const toRawCell = (
  type: string,
  value: string | null,
  inline: string | null,
  formula: boolean,
  strings: readonly string[],
): RawCell => {
  const nonEmpty = (v: string | null) => (v === "" ? null : v);
  switch (type) {
    case "s": {
      const index = value !== null && /^\d+$/.test(value) ? Number(value) : -1;
      const text = strings[index];
      return text === undefined
        ? { kind: "invalid", text: null, formula }
        : { kind: "string", text, formula };
    }
    case "inlineStr":
      return { kind: "string", text: inline, formula };
    case "str":
      return { kind: "string", text: value, formula };
    case "b":
      return { kind: "boolean", text: nonEmpty(value), formula };
    case "e":
      return { kind: "error", text: nonEmpty(value), formula };
    case "d":
      return { kind: "date", text: nonEmpty(value), formula };
    case "n":
    case "":
      return { kind: "number", text: nonEmpty(value), formula };
    default:
      return { kind: "invalid", text: null, formula };
  }
};

// Đọc một sheet: dòng 1 là tiêu đề (trả về chữ của `columns` ô đầu), dòng ≥ 2 có dữ liệu thì giữ.
// Dừng sớm khi vượt trần ô hoặc trần dòng.
const readSheet = async (
  parts: Uint8Array[],
  strings: readonly string[],
  columns: number,
  maxRows: number,
  ctx: Context,
): Promise<SheetResult> => {
  const header: (string | null)[] = Array.from({ length: columns }, () => null);
  const rows: RawRow[] = [];
  let cellCount = 0;
  let rowNumber = 0;
  let cells: (RawCell | null)[] = [];
  let nextCol = 0;
  let cell: {
    col: number;
    type: string;
    value: string | null;
    inline: string | null;
    formula: boolean;
  } | null = null;
  let inV = false;
  let inIs = false;
  let inT = false;
  let phonetic = 0;

  await runXml(
    parts,
    (parser) => {
      parser.on("opentag", (tag) => {
        const name = localName(tag.name);
        if (name === "row") {
          rowNumber = nextRowNumber(tag.attributes["r"], rowNumber);
          cells = Array.from({ length: columns }, () => null);
          nextCol = 0;
        } else if (name === "c") {
          cellCount++;
          if (ctx.stats) ctx.stats.cells = cellCount;
          if (cellCount > ctx.limits.maxCells) throw new ImportFileError("IMPORT_TOO_MANY_ROWS");
          const ref = tag.attributes["r"];
          const col = (ref === undefined ? null : columnOf(ref)) ?? nextCol + 1;
          nextCol = col;
          cell = {
            col,
            type: tag.attributes["t"] ?? "",
            value: null,
            inline: null,
            formula: false,
          };
        } else if (cell) {
          if (name === "v") {
            inV = true;
            cell.value = "";
          } else if (name === "f") cell.formula = true;
          else if (name === "is") {
            inIs = true;
            cell.inline = "";
          } else if (inIs && name === "rPh") phonetic++;
          else if (inIs && name === "t" && phonetic === 0) inT = true;
        }
      });
      parser.on("text", (text) => {
        if (!cell) return;
        if (inV && cell.value !== null) {
          cell.value += text;
          if (cell.value.length > ctx.limits.maxSharedStringChars) throw unreadable();
        } else if (inT && cell.inline !== null) {
          cell.inline += text;
          if (cell.inline.length > ctx.limits.maxSharedStringChars) throw unreadable();
        }
      });
      parser.on("closetag", (tag) => {
        const name = localName(tag.name);
        if (name === "v") inV = false;
        else if (name === "t") inT = false;
        else if (name === "rPh") phonetic = Math.max(0, phonetic - 1);
        else if (name === "is") inIs = false;
        else if (name === "c" && cell) {
          if (cell.col >= 1 && cell.col <= columns) {
            cells[cell.col - 1] = toRawCell(
              cell.type,
              cell.value,
              cell.inline,
              cell.formula,
              strings,
            );
          }
          cell = null;
        } else if (name === "row") {
          if (rowNumber === 1) {
            cells.forEach((c, i) => {
              header[i] = c?.kind === "string" ? c.text : null;
            });
          } else if (rowNumber > 1 && cells.some((c) => !isBlankCell(c))) {
            if (rows.length >= maxRows) throw new ImportFileError("IMPORT_TOO_MANY_ROWS");
            rows.push({ row: rowNumber, cells });
          }
        }
      });
    },
    ctx,
  );
  return { header, rows };
};

const normalizeHeader = (s: string | null): string =>
  (s ?? "").normalize("NFC").trim().toLowerCase();

const headerMatches = (actual: (string | null)[], expected: readonly string[]): boolean =>
  expected.every((h, i) => normalizeHeader(actual[i] ?? null) === normalizeHeader(h));

// ----- Điểm vào -----

export const readXlsx = async (
  input: Uint8Array,
  options: ReadOptions = {},
): Promise<ParsedFile> => {
  const ctx = makeContext(options);
  ctx.check();

  // 1. Nhận diện bằng nội dung (không dựa đuôi / MIME)
  if (input.length === 0) throw new ImportFileError("IMPORT_NOT_XLSX");
  if (input.length > ctx.limits.maxFileBytes) throw tooLarge();
  if (hasPrefix(input, CFB)) throw unreadable(); // .xls (BIFF) hoặc xlsx có mật khẩu
  if (hasPrefix(input, ZIP_EMPTY)) throw unreadable(); // zip không có entry nào
  if (!hasPrefix(input, ZIP_LOCAL)) throw new ImportFileError("IMPORT_NOT_XLSX");

  // 2. Thư mục trung tâm: số entry, tên entry
  const entries = readCentralDirectory(input, ctx.limits.maxEntries);
  if (entries.some((e) => isBadEntryName(e.name))) throw unreadable();
  const byName = new Map(entries.map((e) => [e.name, e]));

  // 3. Phải là xlsx (docx, pptx, zip thường → NOT_XLSX), không macro, không liên kết ngoài
  if (!byName.has("xl/workbook.xml")) throw new ImportFileError("IMPORT_NOT_XLSX");
  if (entries.some((e) => e.name.toLowerCase() === "xl/vbaproject.bin")) {
    throw new ImportFileError("IMPORT_NOT_XLSX");
  }
  if (entries.some((e) => e.name.toLowerCase().startsWith("xl/externallinks/"))) throw mismatch();

  const read = async (name: string): Promise<Uint8Array[]> => {
    const entry = byName.get(name);
    if (!entry) throw unreadable();
    return inflateEntry(input, entry, ctx);
  };

  const contentTypes = byName.get("[Content_Types].xml");
  if (!contentTypes) throw unreadable();
  await checkContentTypes(await read("[Content_Types].xml"), ctx);

  // 4. Sheet cần đọc (theo tên sau NFC); sheet khác không bao giờ được giải nén
  const sheets = await readWorkbook(await read("xl/workbook.xml"), ctx);
  const courtsRef = sheets.find((s) => s.name === SHEET_COURTS);
  const pricesRef = sheets.find((s) => s.name === SHEET_PRICES);
  if (!courtsRef && !pricesRef) throw mismatch();

  const rels = byName.has("xl/_rels/workbook.xml.rels")
    ? await readRelationships(await read("xl/_rels/workbook.xml.rels"), ctx)
    : new Map<string, string>();
  const pathOf = (ref: SheetRef | undefined): string | null => {
    if (!ref) return null;
    const target = rels.get(ref.relId);
    if (target === undefined || !WORKSHEET_PATH.test(target)) throw mismatch();
    return target;
  };
  const courtsPath = pathOf(courtsRef);
  const pricesPath = pathOf(pricesRef);

  const strings = byName.has("xl/sharedStrings.xml")
    ? await readSharedStrings(await read("xl/sharedStrings.xml"), ctx)
    : [];

  // 5. Đọc từng sheet, kiểm tiêu đề mẫu
  const readTable = async (
    path: string | null,
    headers: readonly string[],
    maxRows: number,
  ): Promise<RawRow[]> => {
    if (path === null) return []; // thiếu một sheet = sheet rỗng (TL-11)
    const sheet = await readSheet(await read(path), strings, headers.length, maxRows, ctx);
    if (!headerMatches(sheet.header, headers)) throw mismatch();
    return sheet.rows;
  };
  const courtRows = await readTable(courtsPath, COURT_HEADERS, ctx.limits.maxCourtRows);
  const priceRows = await readTable(pricesPath, PRICE_HEADERS, ctx.limits.maxPriceRows);

  if (courtRows.length === 0 && priceRows.length === 0) throw new ImportFileError("IMPORT_EMPTY");
  return { courtRows, priceRows };
};

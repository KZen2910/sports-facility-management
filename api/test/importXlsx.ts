import { deflateSync } from "fflate";

// Dựng file .xlsx thử cho excel-import trong BỘ NHỚ (không ghi đĩa), kể cả file "độc": bomb, header
// khai sai, tên entry lạ, XXE... Chỉ dùng trong test (nằm ở test/, không phải src/, nên "chỉ
// xlsxReader.ts import fflate" vẫn đúng với mã nguồn chạy thật). Không dùng exceljs: tự viết XML để
// kiểm soát từng byte.

// ----- CRC32 + zip tối thiểu -----

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export const crc32 = (data: Uint8Array): number => {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = (TABLE[(c ^ (data[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export type ZipSpec = {
  name: string;
  // Nội dung THẬT
  data: Uint8Array | string;
  method?: "deflate" | "store";
  // Giá trị khai trong header (mặc định = thật): để thử "kích thước khai sai", "CRC sai"
  declaredSize?: number;
  declaredCrc?: number;
  // Đã nén sẵn (bỏ qua deflate); dùng cho bomb dựng một lần
  precompressed?: Uint8Array;
  // Ghi đè trường method trong header (kiểu nén lạ)
  rawMethod?: number;
};

const bytes = (s: Uint8Array | string): Uint8Array =>
  typeof s === "string" ? new TextEncoder().encode(s) : s;

export const buildZip = (entries: ZipSpec[], options: { comment?: string } = {}): Uint8Array => {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const raw = bytes(e.data);
    const method = e.rawMethod ?? (e.method === "store" ? 0 : 8);
    const comp = e.precompressed ?? (e.method === "store" ? raw : deflateSync(raw));
    const name = new TextEncoder().encode(e.name);
    const crc = e.declaredCrc ?? crc32(raw);
    const size = e.declaredSize ?? raw.length;

    const local = new Uint8Array(30 + name.length + comp.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, comp.length, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(comp, 30 + name.length);
    locals.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.length, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const comment = new TextEncoder().encode(options.comment ?? "");
  const eocd = new Uint8Array(22 + comment.length);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, comment.length, true);
  eocd.set(comment, 22);
  const out = new Uint8Array(offset + cdSize + eocd.length);
  let p = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
};

// ----- Phần XML của một workbook -----

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type CellSpec =
  | string
  | number
  | null
  // Ô tự dựng: t = kiểu (s, str, inlineStr, n, b, e, d), v = <v>, f = <f>, inline = <is><t>
  | { t?: string; v?: string; f?: string; inline?: string; richText?: string[] };

export type RowSpec = CellSpec[] | { r?: number; cells: CellSpec[]; hidden?: boolean };

export type SheetSpec = { name: string; rows: RowSpec[]; xml?: string };

export const COURT_HEADER_ROW = ["Tên sân con", "Môn"];
export const PRICE_HEADER_ROW = ["Sân con", "Thứ", "Bắt đầu", "Kết thúc", "Giá mỗi giờ (₫)"];

const columnName = (n: number): string => {
  let s = "";
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26))
    s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
};

export type MakeOptions = {
  sheets: SheetSpec[];
  // true: chữ → shared string (như Excel); false: inlineStr (như exceljs)
  sharedStrings?: boolean;
  // Tiền tố namespace cho mọi thẻ (Strict / "x:")
  prefix?: string;
  // Bỏ thuộc tính r của ô và dòng
  omitRefs?: boolean;
  // Entry thêm (độc), thay phần mặc định theo tên
  extra?: ZipSpec[];
  override?: Record<string, string | Uint8Array>;
  // Bỏ bớt entry mặc định theo tên
  omit?: string[];
  contentTypesExtra?: string;
  strictNamespace?: boolean;
  relTargets?: Record<string, string>;
  // Chú thích của zip (đệm file cho đủ số byte mong muốn mà vẫn là zip hợp lệ)
  comment?: string;
};

export const makeXlsx = (options: MakeOptions): Uint8Array => {
  const { prefix = "", omitRefs = false } = options;
  const useSst = options.sharedStrings ?? true;
  const tag = (name: string) => (prefix ? `${prefix}:${name}` : name);
  const ns = options.strictNamespace
    ? "http://purl.oclc.org/ooxml/spreadsheetml/main"
    : "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const nsAttr = prefix ? `xmlns:${prefix}="${ns}"` : `xmlns="${ns}"`;

  const sst: string[] = [];
  const sstIndex = (s: string): number => {
    const i = sst.indexOf(s);
    if (i >= 0) return i;
    sst.push(s);
    return sst.length - 1;
  };

  const cellXml = (cell: CellSpec, ref: string): string => {
    const r = omitRefs ? "" : ` r="${ref}"`;
    if (cell === null) return "";
    if (typeof cell === "number")
      return `<${tag("c")}${r}><${tag("v")}>${cell}</${tag("v")}></${tag("c")}>`;
    if (typeof cell === "string") {
      if (useSst) {
        return `<${tag("c")}${r} t="s"><${tag("v")}>${sstIndex(cell)}</${tag("v")}></${tag("c")}>`;
      }
      return `<${tag("c")}${r} t="inlineStr"><${tag("is")}><${tag("t")}>${esc(cell)}</${tag("t")}></${tag("is")}></${tag("c")}>`;
    }
    const t = cell.t === undefined ? "" : ` t="${cell.t}"`;
    const f = cell.f === undefined ? "" : `<${tag("f")}>${esc(cell.f)}</${tag("f")}>`;
    const v = cell.v === undefined ? "" : `<${tag("v")}>${esc(cell.v)}</${tag("v")}>`;
    let inline = "";
    if (cell.inline !== undefined) {
      inline = `<${tag("is")}><${tag("t")}>${esc(cell.inline)}</${tag("t")}></${tag("is")}>`;
    }
    if (cell.richText) {
      inline = `<${tag("is")}>${cell.richText.map((x) => `<${tag("r")}><${tag("t")}>${esc(x)}</${tag("t")}></${tag("r")}>`).join("")}</${tag("is")}>`;
    }
    return `<${tag("c")}${r}${t}>${f}${v}${inline}</${tag("c")}>`;
  };

  const sheetXml = (sheet: SheetSpec): string => {
    if (sheet.xml !== undefined) return sheet.xml;
    const rows = sheet.rows.map((row, i) => {
      const cells = Array.isArray(row) ? row : row.cells;
      const n = !Array.isArray(row) && row.r !== undefined ? row.r : i + 1;
      const hidden = !Array.isArray(row) && row.hidden ? ' hidden="1"' : "";
      const rowRef = omitRefs ? "" : ` r="${n}"`;
      const body = cells.map((c, k) => cellXml(c, `${columnName(k + 1)}${n}`)).join("");
      return `<${tag("row")}${rowRef}${hidden}>${body}</${tag("row")}>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${tag("worksheet")} ${nsAttr}><${tag("sheetData")}>${rows.join("")}</${tag("sheetData")}></${tag("worksheet")}>`;
  };

  const sheetFiles = options.sheets.map((s, i) => ({
    path: `xl/worksheets/sheet${i + 1}.xml`,
    xml: sheetXml(s),
  }));

  const parts: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${options.contentTypesExtra ?? ""}</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?><${tag("workbook")} ${nsAttr} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><${tag("sheets")}>${options.sheets
      .map(
        (s, i) => `<${tag("sheet")} name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join("")}</${tag("sheets")}></${tag("workbook")}>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${options.sheets
      .map((_s, i) => {
        const target = options.relTargets?.[`rId${i + 1}`] ?? `worksheets/sheet${i + 1}.xml`;
        return `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${esc(target)}"/>`;
      })
      .join("")}</Relationships>`,
  };
  for (const f of sheetFiles) parts[f.path] = f.xml;
  if (useSst) {
    parts["xl/sharedStrings.xml"] =
      `<?xml version="1.0" encoding="UTF-8"?><${tag("sst")} ${nsAttr} count="${sst.length}" uniqueCount="${sst.length}">${sst.map((s) => `<${tag("si")}><${tag("t")}>${esc(s)}</${tag("t")}></${tag("si")}>`).join("")}</${tag("sst")}>`;
  }
  for (const [name, value] of Object.entries(options.override ?? {})) parts[name] = value;
  for (const name of options.omit ?? []) delete parts[name];

  const entries: ZipSpec[] = Object.entries(parts).map(([name, data]) => ({ name, data }));
  return buildZip([...entries, ...(options.extra ?? [])], {
    ...(options.comment === undefined ? {} : { comment: options.comment }),
  });
};

// File mẫu nhỏ: hai sheet đúng tiêu đề, dòng dữ liệu từ dòng 2
export type FileSpec = {
  courts?: RowSpec[] | undefined;
  prices?: RowSpec[] | undefined;
  guide?: boolean;
} & Partial<Omit<MakeOptions, "sheets">>;

export const makeFile = ({ courts, prices, guide = true, ...rest }: FileSpec = {}): Uint8Array => {
  const sheets: SheetSpec[] = [];
  if (guide)
    sheets.push({ name: "Hướng dẫn", rows: [["Quy tắc"], [{ t: "str", f: "1+1", v: "2" }]] });
  if (courts) sheets.push({ name: "Sân con", rows: [COURT_HEADER_ROW, ...courts] });
  if (prices) sheets.push({ name: "Bảng giá", rows: [PRICE_HEADER_ROW, ...prices] });
  return makeXlsx({ ...rest, sheets });
};

// ----- Bomb / file độc -----

// Sheet hợp lệ về cấu trúc nhưng chứa `megabytes` MB khoảng trắng; nén còn vài chục KB
export const bombSheetFile = (megabytes: number): Uint8Array => {
  const head = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`;
  const tail = `</sheetData></worksheet>`;
  const filler = new Uint8Array(Math.floor(megabytes * 1024 * 1024)).fill(0x20);
  const data = new Uint8Array(head.length + filler.length + tail.length);
  data.set(new TextEncoder().encode(head), 0);
  data.set(filler, head.length);
  data.set(new TextEncoder().encode(tail), head.length + filler.length);
  return makeXlsx({
    sheets: [
      { name: "Sân con", rows: [COURT_HEADER_ROW, ["Sân 1", "Pickleball"]] },
      { name: "Bảng giá", rows: [], xml: "" },
    ],
    override: { "xl/worksheets/sheet2.xml": data },
  });
};

export const textOf = (s: string): Uint8Array => new TextEncoder().encode(s);

// File xlsx hợp lệ dài ĐÚNG `bytes` byte: đệm bằng một entry thừa (docProps/pad.bin, lưu không nén). Không
// dùng chú thích zip vì Excel không ghi chú thích dài và bộ đọc chỉ tìm EOCD trong 64 KB cuối.
export const paddedFile = (bytes: number, spec: FileSpec = {}): Uint8Array => {
  const build = (pad: number): Uint8Array =>
    makeFile({
      ...spec,
      extra: [
        ...(spec.extra ?? []),
        { name: "docProps/pad.bin", data: new Uint8Array(pad), method: "store" },
      ],
    });
  const overhead = build(0).length;
  if (overhead > bytes) throw new Error("File gốc đã dài hơn số byte yêu cầu");
  const out = build(bytes - overhead);
  if (out.length !== bytes) throw new Error(`Đệm sai: ${out.length} ≠ ${bytes}`);
  return out;
};

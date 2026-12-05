import { Readable, Writable } from "node:stream";
import ExcelJS from "exceljs";
import JSZip from "jszip";

// Tiện ích test đọc lại file .xlsx (excel-export): giải nén lấy XML thô và nạp bằng exceljs reader.
// Nằm ở test/ (không phải src/) để "chỉ xlsxWriter.ts import exceljs" vẫn đúng với mã nguồn chạy thật.
// `jszip` là thư viện zip nội bộ của exceljs (cùng cây phụ thuộc, không thêm gói mới).

export const gather = async (readable: Readable): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of readable) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
};

// Writable gom mọi byte vào bộ nhớ (thay cho response HTTP khi test ghi file)
export const memorySink = () => {
  const chunks: Buffer[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      chunks.push(chunk);
      cb();
    },
  });
  return { sink, bytes: () => Buffer.concat(chunks) };
};

// Giải nén, kiểm CRC; ném lỗi khi thiếu central directory
export const unzipParts = async (file: Uint8Array): Promise<Record<string, string>> => {
  const zip = await JSZip.loadAsync(file, { checkCRC32: true });
  const parts: Record<string, string> = {};
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) parts[name] = await entry.async("string");
  }
  return parts;
};

export const loadWorkbook = async (file: Buffer | Uint8Array): Promise<ExcelJS.Workbook> => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(file as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return wb;
};

export const ValueType = ExcelJS.ValueType;

// Hai byte cuối của mọi file zip hợp lệ nằm trong 22 byte cuối (EOCD, chữ ký PK\x05\x06)
export const hasZipEnd = (file: Uint8Array): boolean =>
  Buffer.from(file)
    .subarray(Math.max(0, file.length - 22))
    .includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));

// Parser nhị phân cho supertest: .buffer(true).parse(binaryParser)
export const binaryParser = (
  res: NodeJS.ReadableStream,
  cb: (err: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
  res.on("error", (e: Error) => cb(e, Buffer.alloc(0)));
};

// Giá trị ô chữ đọc lại là { richText: [{ text }] } (inlineStr có <r>): trả về chuỗi
export const plainValue = (value: ExcelJS.CellValue | undefined): unknown => {
  if (value && typeof value === "object" && "richText" in value) {
    return value.richText.map((r) => r.text).join("");
  }
  return value ?? null;
};

// Sheet → mảng giá trị từng dòng (dòng 1 là tiêu đề), ô trống là null, ô chữ là chuỗi
export const sheetRows = (wb: ExcelJS.Workbook, name: string): unknown[][] => {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`Không có sheet "${name}"`);
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values: unknown[] = [];
    for (let c = 1; c <= ws.columnCount; c++) values.push(plainValue(row.getCell(c).value));
    rows.push(values);
  });
  return rows;
};

// Mọi chuỗi trong 6 sheet (tiêu đề + dữ liệu) nối lại, dùng để tìm chuỗi canary
export const allText = (wb: ExcelJS.Workbook): string =>
  wb.worksheets
    .flatMap((ws) => sheetRows(wb, ws.name).flat())
    .filter((v): v is string => typeof v === "string")
    .join(String.fromCharCode(10));

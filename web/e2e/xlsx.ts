import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

// Đọc lại file .xlsx đã tải trong E2E (excel-export M01..M15). Dùng exceljs và jszip có sẵn trong
// api/node_modules (API đã ghim exceljs 4.4.0) nên web không phải thêm thư viện; load bằng
// createRequire vì không nằm trong node_modules của web. Đường dẫn tính từ vị trí file này
// (web/e2e → ../../api), không phụ thuộc thư mục chạy; web không khai báo "type": "module" nên
// Playwright nạp file này dạng CommonJS và có __dirname.
const apiRequire = createRequire(path.resolve(__dirname, "..", "..", "api", "package.json"));

export type XlsxCell = { value: unknown; type: number; numFmt?: string };
export type XlsxRow = { getCell(column: number): XlsxCell };
export type XlsxSheet = { name: string; rowCount: number; getRow(index: number): XlsxRow };
type Workbook = { worksheets: XlsxSheet[]; xlsx: { load(buffer: Buffer): Promise<unknown> } };
type ExcelJs = { Workbook: new () => Workbook };
type JsZip = {
  loadAsync(
    buffer: Buffer,
  ): Promise<{ file(name: string): { async(kind: "string"): Promise<string> } | null }>;
};

export async function readWorkbook(file: string): Promise<{ sheets: XlsxSheet[]; buffer: Buffer }> {
  const ExcelJS = apiRequire("exceljs") as ExcelJs;
  const buffer = await readFile(file);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return { sheets: workbook.worksheets, buffer };
}

/** XML thô của sheet thứ n (1..6) để kiểm không có công thức (<f>) và không có ô t="str". */
export async function sheetXml(buffer: Buffer, index: number): Promise<string> {
  const JSZip = apiRequire("jszip") as JsZip;
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file(`xl/worksheets/sheet${index}.xml`);
  if (!entry) throw new Error(`Không có sheet${index}.xml trong file`);
  return entry.async("string");
}

/** Chữ của ô: chuỗi thường hoặc rich text (exceljs đọc ô inlineStr thành { richText }). */
export function cellText(cell: XlsxCell): string {
  const { value } = cell;
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "richText" in value) {
    const parts = (value as { richText: Array<{ text: string }> }).richText;
    return parts.map((part) => part.text).join("");
  }
  return "";
}

/** Số cột có tiêu đề `header` ở dòng 1 (1-based), hoặc ném lỗi. */
export function columnOf(sheet: XlsxSheet, header: string): number {
  const row = sheet.getRow(1);
  for (let column = 1; column <= 30; column += 1) {
    if (cellText(row.getCell(column)) === header) return column;
  }
  throw new Error(`Sheet "${sheet.name}" không có cột "${header}"`);
}

/** Dòng (2..rowCount) có ô cột `column` bằng `text`; undefined nếu không có. */
export function findRow(sheet: XlsxSheet, column: number, text: string): XlsxRow | undefined {
  for (let index = 2; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    if (cellText(row.getCell(column)) === text) return row;
  }
  return undefined;
}

/** Ô số nguyên của dòng (ném lỗi nếu ô không phải số). */
export function numberAt(row: XlsxRow, column: number): number {
  const { value } = row.getCell(column);
  if (typeof value !== "number") throw new Error(`Ô cột ${column} không phải số: ${String(value)}`);
  return value;
}

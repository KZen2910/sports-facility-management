import { Writable } from "node:stream";
import { stream } from "exceljs";
import type { Response } from "express";
import {
  type Cell,
  type ColumnSpec,
  type ListValidation,
  type SheetData,
  type SheetRow,
  contentDisposition,
} from "./exports.view";

// NƠI DUY NHẤT import `exceljs` (ADR-0019): muốn đổi thư viện chỉ sửa file này. Ghi file .xlsx theo
// luồng (WorkbookWriter): từng dòng đi thẳng vào zip, bộ nhớ không tăng theo số dòng.
//
// An toàn:
// - MỌI chuỗi ghi dạng ô chữ inlineStr (`richText`), không bao giờ chuỗi thô (t="str" là "kết quả
//   công thức dạng chuỗi"), `formula` hay `hyperlink` → không có công thức độc (BR-06).
// - `archiver` phát lỗi qua sự kiện 'error'; không gắn handler thì Node coi là uncaught và sập tiến
//   trình. Handler gắn NGAY khi tạo workbook; lỗi được ghi nhớ rồi báo qua drained() / finish().
// - Lỗi giữa chừng: abort() không kết thúc zip (không có central directory) rồi phá đích, nên
//   file nhận được không bao giờ mở được như một file đủ (AC-05.4).

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const FILE_CREATOR = "Sports Facility Management";

// Lý do dừng (AbortSignal.reason): client ngắt kết nối hoặc quá thời gian
export type AbortReason = "CLIENT_CLOSED" | "TIMEOUT";

export class ExportAborted extends Error {
  constructor(public readonly reason: AbortReason) {
    super(`Xuất file bị dừng: ${reason}`);
    this.name = "ExportAborted";
  }
}

const abortReasonOf = (signal: AbortSignal): AbortReason =>
  signal.reason === "TIMEOUT" ? "TIMEOUT" : "CLIENT_CLOSED";

export type SheetWriter = {
  addRow(row: SheetRow): void;
  commit(): void;
};

export type XlsxWriter = {
  addSheet(
    columns: readonly ColumnSpec[],
    name: string,
    dataValidations?: readonly ListValidation[],
  ): SheetWriter;
  // Chờ bộ đệm đích vơi (backpressure). Ném ExportAborted khi signal bị huỷ, ném lỗi đã ghi nhớ
  // khi zip / đích đã hỏng.
  drained(signal: AbortSignal): Promise<void>;
  // Kết thúc zip (ghi central directory) và chờ đích nhận xong. Đua với: đích đóng / lỗi và signal
  // bị huỷ (client ngắt, quá hạn 60 giây); thua thì phá zip + đích rồi ném ExportAborted / lỗi đã ghi
  // nhớ, nên không bao giờ treo khi client không đọc.
  finish(signal: AbortSignal): Promise<void>;
  // Phá dở dang: KHÔNG kết thúc zip
  abort(): void;
};

type ArchiverLike = {
  on(event: "error" | "warning", cb: (err: Error) => void): unknown;
  abort(): void;
};

// `wb.zip` là thuộc tính nội bộ của exceljs (không có trong kiểu công khai). Kiểm lúc chạy để khi nâng
// phiên bản exceljs mà thuộc tính này đổi, lỗi báo rõ ngay thay vì "Cannot read properties of undefined".
export const assertArchiver = (zip: unknown): ArchiverLike => {
  const candidate = zip as { on?: unknown; abort?: unknown } | null | undefined;
  if (typeof candidate?.on !== "function" || typeof candidate.abort !== "function") {
    throw new Error(
      "exceljs không còn lộ `WorkbookWriter.zip` kiểu archiver (cần on() và abort()); xem ADR-0019 trước khi nâng exceljs",
    );
  }
  return zip as ArchiverLike;
};

// Cột A..Z, AA..: autoFilter "A1:T1"
const columnLetter = (n: number): string => {
  let s = "";
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26))
    s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
};

const BOLD = { bold: true } as const;

// `dataValidations` của WorksheetWriter có thật (exceljs ghi ở bước commit) nhưng không có trong kiểu
// công khai. Kiểm lúc chạy để khi nâng exceljs mà thuộc tính này đổi, lỗi báo rõ (cùng cách assertArchiver).
type ValidationsLike = { add(address: string, validation: unknown): unknown };
const dataValidationsOf = (ws: unknown): ValidationsLike => {
  const candidate = (ws as { dataValidations?: Partial<ValidationsLike> } | null)?.dataValidations;
  if (typeof candidate?.add !== "function") {
    throw new Error(
      "exceljs không còn lộ `WorksheetWriter.dataValidations.add`; xem ADR-0019 trước khi nâng exceljs",
    );
  }
  return candidate as ValidationsLike;
};

export const createXlsxWriter = (out: Writable, now: Date = new Date()): XlsxWriter => {
  const wb = new stream.xlsx.WorkbookWriter({
    stream: out,
    useStyles: true,
    useSharedStrings: false,
  });
  wb.creator = FILE_CREATOR;
  wb.lastModifiedBy = FILE_CREATOR;
  wb.created = now;
  wb.modified = now;

  let failure: Error | null = null;
  let aborted = false;
  const fail = (err: Error) => {
    failure ??= err;
  };
  // Đích hỏng (client ngắt, socket lỗi) cũng không được thành lỗi chưa bắt
  out.on("error", fail);
  const zip = assertArchiver((wb as unknown as { zip?: unknown }).zip);
  zip.on("error", (err) => {
    fail(err);
    out.destroy(err);
  });
  zip.on("warning", fail);

  const assertAlive = () => {
    if (failure) throw failure;
  };

  const toValue = (cell: Cell) => {
    if (cell === null) return null;
    // richText → t="inlineStr" + <is><r><t>…</t></r></is> (ô chữ đúng chuẩn OOXML)
    if (cell.kind === "text") return { richText: [{ text: cell.value }] };
    return cell.value;
  };

  const abortAll = () => {
    if (aborted) return;
    aborted = true;
    try {
      zip.abort();
    } catch {
      // archiver có thể đã ngừng; vẫn phải phá đích
    }
    out.destroy();
  };

  return {
    addSheet(columns, name, dataValidations = []) {
      assertAlive();
      const lastColumn = columnLetter(columns.length);
      const ws = wb.addWorksheet(name, {
        views: [{ state: "frozen", ySplit: 1 }],
        properties: { defaultRowHeight: 15 },
      });
      ws.columns = columns.map((c) => ({
        width: c.width,
        ...(c.numFmt === undefined ? {} : { style: { numFmt: c.numFmt } }),
      }));
      ws.autoFilter = `A1:${lastColumn}1`;
      // Danh sách chọn: ghi MỘT vùng (B2:B51) cho mỗi cột. KHÔNG thêm từng ô: bộ gộp vùng của exceljs
      // sắp địa chỉ theo chuỗi ("B10" < "B2") nên sinh các sqref chồng nhau, Excel có thể báo file hỏng.
      const validations = dataValidationsOf(ws);
      for (const v of dataValidations) {
        const col = columnLetter(v.column);
        validations.add(`${col}${v.fromRow}:${col}${v.toRow}`, {
          type: "list",
          allowBlank: true,
          formulae: [v.formula],
        });
      }

      const write = (row: SheetRow, bold: boolean) => {
        assertAlive();
        const r = ws.addRow(row.cells.map(toValue));
        row.cells.forEach((cell, i) => {
          if (cell === null) return;
          const target = r.getCell(i + 1);
          if (cell.kind !== "text") target.numFmt = cell.format;
          else {
            const fmt = columns[i]?.numFmt;
            if (fmt !== undefined) target.numFmt = fmt;
          }
          if (bold) target.font = BOLD;
        });
        r.commit();
      };
      // Dòng 1: tiêu đề in đậm
      write({ cells: columns.map((c) => ({ kind: "text" as const, value: c.header })) }, true);
      return {
        addRow: (row) => write(row, row.bold === true),
        commit: () => {
          assertAlive();
          void ws.commit();
        },
      };
    },

    drained(signal) {
      return new Promise<void>((resolve, reject) => {
        if (signal.aborted) return reject(new ExportAborted(abortReasonOf(signal)));
        if (failure) return reject(failure);
        const finishedWith = (settle: () => void) => {
          out.off("drain", onDrain);
          out.off("close", onClose);
          signal.removeEventListener("abort", onAbort);
          settle();
        };
        const onDrain = () => finishedWith(resolve);
        const onClose = () =>
          finishedWith(() => reject(failure ?? new ExportAborted("CLIENT_CLOSED")));
        const onAbort = () => finishedWith(() => reject(new ExportAborted(abortReasonOf(signal))));
        if (!out.writableNeedDrain) {
          // Nhường vòng lặp sự kiện để archiver kịp đọc phần vừa ghi
          setImmediate(() => (failure ? reject(failure) : resolve()));
          return;
        }
        out.once("drain", onDrain);
        out.once("close", onClose);
        signal.addEventListener("abort", onAbort, { once: true });
      });
    },

    finish(signal) {
      assertAlive();
      return new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          out.off("close", onClose);
          out.off("error", onError);
          signal.removeEventListener("abort", onAbort);
        };
        const lose = (err: Error) => {
          cleanup();
          abortAll(); // phá zip + đích: không để archiver ghi tiếp vào đích không ai đọc
          reject(err);
        };
        const onAbort = () => lose(new ExportAborted(abortReasonOf(signal)));
        const onError = (err: Error) => lose(failure ?? err);
        // Đích đóng khi đã ghi xong là bình thường (res 'close' sau 'finish'); chưa xong là bị ngắt
        const onClose = () => {
          if (!out.writableFinished) lose(failure ?? new ExportAborted("CLIENT_CLOSED"));
        };
        if (signal.aborted) return onAbort();
        out.once("close", onClose);
        out.once("error", onError);
        signal.addEventListener("abort", onAbort, { once: true });
        wb.commit().then(
          () => {
            cleanup();
            if (failure) reject(failure);
            else resolve();
          },
          (err: unknown) => lose(err instanceof Error ? err : new Error(String(err))),
        );
      });
    },

    abort: abortAll,
  };
};

// Ghi sheet nhỏ trọn gói (sheet 1–5)
export const writeSheet = (writer: XlsxWriter, data: SheetData): void => {
  const sheet = writer.addSheet(data.columns, data.name, data.dataValidations);
  for (const row of data.rows) sheet.addRow(row);
  sheet.commit();
};

// ----- Đích là bộ đệm (file nhỏ, ví dụ file mẫu nhập Excel – design excel-import 3.3) -----

// Ghi cả file vào bộ nhớ rồi trả Buffer: lỗi nào cũng ném ra TRƯỚC khi có byte nào gửi cho client nên
// vẫn trả JSON như mọi API, không cần phá socket. Chỉ dùng cho file vài chục KB.
export const writeXlsxToBuffer = async (
  build: (writer: XlsxWriter) => void,
  now: Date = new Date(),
): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  const out = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk);
      callback();
    },
  });
  const writer = createXlsxWriter(out, now);
  try {
    build(writer);
    await writer.finish(new AbortController().signal);
  } catch (err) {
    writer.abort();
    throw err;
  }
  return Buffer.concat(chunks);
};

// ----- Đích là response HTTP -----

export type XlsxSink = {
  // Đặt header tải file, gửi header đi và mở workbook. Sau lời gọi này lỗi KHÔNG còn trả JSON được.
  start(fileName: string): XlsxWriter;
  readonly started: boolean;
  // Phá kết nối (lỗi sau byte đầu): không end(), không có central directory
  abort(): void;
};

export const createHttpXlsxSink = (res: Response, now: Date): XlsxSink => {
  let writer: XlsxWriter | null = null;
  return {
    start(fileName) {
      res.status(200);
      res.setHeader("Content-Type", XLSX_MIME);
      res.setHeader("Content-Disposition", contentDisposition(fileName));
      // no-transform: proxy (next start / rewrite) không nén hay gom buffer; xlsx vốn đã là zip
      res.setHeader("Cache-Control", "no-store, no-transform");
      res.flushHeaders();
      writer = createXlsxWriter(res, now);
      return writer;
    },
    get started() {
      return writer !== null;
    },
    abort() {
      if (writer) writer.abort();
      else res.destroy();
    },
  };
};

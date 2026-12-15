import type { NextFunction, Request, Response } from "express";
import { AppError, serverBusy, unauthorized } from "../../lib/errors";
import { isResponseClosed } from "./exports.lock";
import { ExportAborted, type XlsxSink, createHttpXlsxSink } from "./xlsxWriter";

// Khung chạy chung của mọi API xuất Excel (excel-export 2.5, admin-analytics 2.10): tạo AbortController
// (client ngắt / quá hạn), tạo sink, gọi việc xuất, xử lý lỗi theo giai đoạn rồi gọi `log` đúng MỘT lần
// (không có dữ liệu cá nhân).
//   - Lỗi TRƯỚC byte đầu (sink chưa start): next(err) → errorHandler trả JSON như mọi API.
//   - Lỗi SAU byte đầu: không còn trả JSON được → phá socket (sink.abort), KHÔNG next(err): client
//     nhận lỗi đọc stream và file thiếu central directory nên không mở được.
// Việc nhận / nhả khoá "đang tạo file" do controller làm (takeExportLock + finally), không nằm ở đây.

// Mã lỗi để log: KHÔNG lấy `message` (lỗi DB có thể chứa tham số truy vấn, họ tên, email). Lỗi của
// driver / Prisma có `code` chuỗi (vd. P2028, ER_LOCK_DEADLOCK) thì ghi mã đó để chẩn đoán.
export const errorCodeOf = (err: unknown): string => {
  if (err instanceof AppError) return err.code;
  if (err instanceof ExportAborted) return err.reason;
  if (typeof err === "object" && err !== null && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return err instanceof Error ? err.name : "UNKNOWN";
};

export type ExportRunContext = {
  userId: number;
  now: Date;
  sink: XlsxSink;
  signal: AbortSignal;
};

export type ExportRunLog<R extends string> = {
  userId: number;
  result: R;
  // Chỉ có khi result khác "OK"
  errorCode: string | undefined;
  ms: number;
};

export type ExportRunOptions<R extends string> = {
  timeoutMs: number;
  // Việc xuất thật sự (đọc DB, ghi sheet). Ném lỗi để báo thất bại.
  execute: (ctx: ExportRunContext) => Promise<void>;
  // Lỗi → kết quả để ghi log (ExportAborted → reason của nó, đã xử lý ở đây nếu classify không biết)
  classify: (err: unknown, started: boolean) => R;
  ok: R;
  log: (entry: ExportRunLog<R>) => void;
};

export const runExport = async <R extends string>(
  req: Request,
  res: Response,
  next: NextFunction,
  { timeoutMs, execute, classify, ok, log }: ExportRunOptions<R>,
): Promise<void> => {
  if (!req.user) return next(unauthorized());
  const userId = req.user.id;
  const began = performance.now();
  const now = new Date();

  // Hạn cứng cho TOÀN request, kể cả giai đoạn kết thúc zip (finish nhận cùng signal)
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort("TIMEOUT"), timeoutMs);
  // `close` của response luôn chạy; chưa ghi xong mà đóng = client ngắt kết nối
  res.once("close", () => {
    clearTimeout(timer);
    if (!res.writableFinished) abort.abort("CLIENT_CLOSED");
  });
  // Client đã đi trước khi tới đây (`close` đã phát, ta nghe muộn) → dừng ngay, không đụng DB
  if (isResponseClosed(res)) {
    clearTimeout(timer);
    abort.abort("CLIENT_CLOSED");
  }

  const sink = createHttpXlsxSink(res, now);
  let result: R = ok;
  let errorCode: string | undefined;
  try {
    await execute({ userId, now, sink, signal: abort.signal });
  } catch (err) {
    result = classify(err, sink.started);
    errorCode = errorCodeOf(err);
    if (sink.started) {
      sink.abort();
    } else if (err instanceof ExportAborted) {
      // Quá hạn trước byte đầu → hệ thống bận; client đã ngắt thì không còn ai nhận
      if (err.reason === "TIMEOUT") next(serverBusy());
    } else {
      next(err);
    }
  } finally {
    clearTimeout(timer);
    log({ userId, result, errorCode, ms: Math.round(performance.now() - began) });
  }
};

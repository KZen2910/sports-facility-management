import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError, serverBusy, unauthorized } from "../../lib/errors";
import { logger } from "../../lib/logger";
import {
  DEFAULT_EXPORT_OPTIONS,
  type ExportOptions,
  type ExportStats,
  exportBookings,
} from "./exports.service";
import { EXPORT_TIMEOUT_MS, type ExportQuery } from "./exports.schema";
import { isResponseClosed, takeExportLock } from "./exports.lock";
import { ExportAborted, createHttpXlsxSink } from "./xlsxWriter";

// Controller xuất Excel (design 2.5): tạo AbortController (client ngắt / quá 60 giây), gọi service,
// xử lý lỗi theo giai đoạn và ghi MỘT dòng log không có dữ liệu cá nhân (BR-09).
//   - Lỗi TRƯỚC byte đầu (sink chưa start): next(err) → errorHandler trả JSON như mọi API.
//   - Lỗi SAU byte đầu: không còn trả JSON được → phá socket (sink.abort), KHÔNG next(err): client
//     nhận lỗi đọc stream và file thiếu central directory nên không mở được (AC-05.4).
// Mọi lỗi của stream / archiver đều được bắt ở đây hoặc ở xlsxWriter, không để sập tiến trình.

export type ExportResult =
  "OK" | "TOO_LARGE" | "VENUE_NOT_FOUND" | "INTERRUPTED" | "CLIENT_CLOSED" | "TIMEOUT" | "ERROR";

export type ExportRouteOptions = ExportOptions & { timeoutMs: number };
export const DEFAULT_ROUTE_OPTIONS: ExportRouteOptions = {
  ...DEFAULT_EXPORT_OPTIONS,
  timeoutMs: EXPORT_TIMEOUT_MS,
};

// Mã lỗi để log: KHÔNG lấy `message` (lỗi DB có thể chứa tham số truy vấn, họ tên, email)
const errorCodeOf = (err: unknown): string => {
  if (err instanceof AppError) return err.code;
  if (err instanceof ExportAborted) return err.reason;
  if (typeof err === "object" && err !== null && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return err instanceof Error ? err.name : "UNKNOWN";
};

const classify = (err: unknown, started: boolean): ExportResult => {
  if (err instanceof ExportAborted) return err.reason;
  if (err instanceof AppError) {
    if (err.code === "EXPORT_TOO_LARGE") return "TOO_LARGE";
    if (err.code === "VENUE_NOT_FOUND") return "VENUE_NOT_FOUND";
  }
  return started ? "INTERRUPTED" : "ERROR";
};

const idOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

const logExport = (
  query: ExportQuery,
  userId: number,
  stats: ExportStats,
  began: number,
  result: ExportResult,
  errorCode: string | undefined,
) => {
  const log = {
    event: "excel_export",
    userId,
    from: query.from,
    to: query.to,
    venueId: query.venueId ?? null,
    courtId: query.courtId ?? null,
    status: query.status ?? null,
    hasQ: query.q !== undefined, // KHÔNG ghi nội dung q
    rows: result === "TOO_LARGE" ? stats.counted : stats.written,
    ms: Math.round(performance.now() - began),
    result,
    ...(errorCode === undefined || result === "TOO_LARGE" || result === "VENUE_NOT_FOUND"
      ? {}
      : { errorCode }),
  };
  if (result === "INTERRUPTED" || result === "TIMEOUT" || result === "ERROR") {
    logger.warn(log, "excel_export");
  } else {
    logger.info(log, "excel_export");
  }
};

const runExport = async (
  req: Request,
  res: Response,
  next: NextFunction,
  options: ExportRouteOptions,
): Promise<void> => {
  let userId: number;
  try {
    userId = idOf(req);
  } catch (err) {
    return next(err);
  }
  const query = req.validated?.query as ExportQuery;
  const began = performance.now();
  const now = new Date();
  const stats: ExportStats = { counted: 0, written: 0 };

  // Hạn cứng 60 giây cho TOÀN request, kể cả giai đoạn kết thúc zip (finish nhận cùng signal)
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort("TIMEOUT"), options.timeoutMs);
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
  let result: ExportResult = "OK";
  let errorCode: string | undefined;
  try {
    await exportBookings(query, userId, now, sink, abort.signal, options, stats);
  } catch (err) {
    result = classify(err, sink.started);
    errorCode = result === "OK" ? undefined : errorCodeOf(err);
    if (sink.started) {
      sink.abort();
    } else if (err instanceof ExportAborted) {
      // Quá 60 giây trước byte đầu → hệ thống bận; client đã ngắt thì không còn ai nhận
      if (err.reason === "TIMEOUT") next(serverBusy());
    } else {
      next(err);
    }
  } finally {
    clearTimeout(timer);
    logExport(query, userId, stats, began, result, errorCode);
  }
};

export const createBookingsHandler =
  (options: ExportRouteOptions = DEFAULT_ROUTE_OPTIONS): RequestHandler =>
  async (req, res, next) => {
    // Nhận quyền sở hữu khoá NGAY (cùng tick với middleware khoá): từ đây khoá chỉ nhả ở `finally`,
    // sau khi việc xuất đã settle (transaction đã trả kết nối), dù client ngắt sớm.
    const releaseLock = takeExportLock(res);
    try {
      await runExport(req, res, next, options);
    } finally {
      releaseLock();
    }
  };

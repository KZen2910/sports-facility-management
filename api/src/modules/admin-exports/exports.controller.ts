import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import {
  DEFAULT_EXPORT_OPTIONS,
  type ExportOptions,
  type ExportStats,
  exportBookings,
} from "./exports.service";
import { EXPORT_TIMEOUT_MS, type ExportQuery } from "./exports.schema";
import { takeExportLock } from "./exports.lock";
import { runExport } from "./exports.run";
import { ExportAborted } from "./xlsxWriter";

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

const classify = (err: unknown, started: boolean): ExportResult => {
  if (err instanceof ExportAborted) return err.reason;
  if (err instanceof AppError) {
    if (err.code === "EXPORT_TOO_LARGE") return "TOO_LARGE";
    if (err.code === "VENUE_NOT_FOUND") return "VENUE_NOT_FOUND";
  }
  return started ? "INTERRUPTED" : "ERROR";
};

const logExport = (
  query: ExportQuery,
  userId: number,
  stats: ExportStats,
  ms: number,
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
    ms,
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

const runBookingsExport = (
  req: Request,
  res: Response,
  next: NextFunction,
  options: ExportRouteOptions,
): Promise<void> => {
  const query = req.validated?.query as ExportQuery;
  const stats: ExportStats = { counted: 0, written: 0 };
  return runExport<ExportResult>(req, res, next, {
    timeoutMs: options.timeoutMs,
    ok: "OK",
    classify,
    execute: ({ userId, now, sink, signal }) =>
      exportBookings(query, userId, now, sink, signal, options, stats),
    log: ({ userId, result, errorCode, ms }) =>
      logExport(query, userId, stats, ms, result, errorCode),
  });
};

export const createBookingsHandler =
  (options: ExportRouteOptions = DEFAULT_ROUTE_OPTIONS): RequestHandler =>
  async (req, res, next) => {
    // Nhận quyền sở hữu khoá NGAY (cùng tick với middleware khoá): từ đây khoá chỉ nhả ở `finally`,
    // sau khi việc xuất đã settle (transaction đã trả kết nối), dù client ngắt sớm.
    const releaseLock = takeExportLock(res);
    try {
      await runBookingsExport(req, res, next, options);
    } finally {
      releaseLock();
    }
  };

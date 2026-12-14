import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError, serverBusy, unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import { logger } from "../../lib/logger";
import { EXPORT_TIMEOUT_MS } from "../admin-exports/exports.schema";
import { isResponseClosed, takeExportLock } from "../admin-exports/exports.lock";
import { ExportAborted, createHttpXlsxSink } from "../admin-exports/xlsxWriter";
import {
  type AnalyticsExportHooks,
  type AnalyticsExportStats,
  exportAnalytics,
} from "./analytics.export";
import type { ExportQuery, GroupedQuery, RangeQuery, TimeseriesQuery } from "./analytics.schema";
import * as service from "./analytics.service";

// Controller chỉ đọc query (đã qua noStore → requireAuth → requireRole(ADMIN) → validate) và trả
// response no-store có meta.serverTime. "Bây giờ" lấy ở đây, truyền vào service (test cố định giờ).

const reply = (res: Response, data: unknown, now: Date) =>
  sendJson(res, { data, meta: { serverTime: now.toISOString() } }, NO_STORE);

export const summary = async (req: Request, res: Response) => {
  const now = new Date();
  reply(res, await service.getSummary(req.validated?.query as RangeQuery, now), now);
};

export const timeseries = async (req: Request, res: Response) => {
  const now = new Date();
  reply(res, await service.getTimeseries(req.validated?.query as TimeseriesQuery), now);
};

export const breakdown = async (req: Request, res: Response) => {
  const now = new Date();
  reply(res, await service.getBreakdown(req.validated?.query as RangeQuery), now);
};

export const occupancy = async (req: Request, res: Response) => {
  const now = new Date();
  reply(res, await service.getOccupancy(req.validated?.query as RangeQuery), now);
};

export const customers = async (req: Request, res: Response) => {
  const now = new Date();
  reply(res, await service.getCustomers(req.validated?.query as GroupedQuery), now);
};

// ----- A6 xuất Excel (design 2.10): cùng khung với controller của admin-exports -----

export type AnalyticsExportRouteOptions = { timeoutMs: number; hooks?: AnalyticsExportHooks };
export const DEFAULT_EXPORT_ROUTE_OPTIONS: AnalyticsExportRouteOptions = {
  timeoutMs: EXPORT_TIMEOUT_MS,
};

const errorCodeOf = (err: unknown): string => {
  if (err instanceof AppError) return err.code;
  if (err instanceof ExportAborted) return err.reason;
  return err instanceof Error ? err.name : "UNKNOWN";
};

const runExport = async (
  req: Request,
  res: Response,
  next: NextFunction,
  options: AnalyticsExportRouteOptions,
): Promise<void> => {
  if (!req.user) return next(unauthorized());
  const userId = req.user.id;
  const query = req.validated?.query as ExportQuery;
  const began = performance.now();
  const now = new Date();
  const stats: AnalyticsExportStats = { rows: 0 };

  // Hạn cứng cho TOÀN request; client ngắt kết nối cũng dừng
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort("TIMEOUT"), options.timeoutMs);
  res.once("close", () => {
    clearTimeout(timer);
    if (!res.writableFinished) abort.abort("CLIENT_CLOSED");
  });
  if (isResponseClosed(res)) {
    clearTimeout(timer);
    abort.abort("CLIENT_CLOSED");
  }

  const sink = createHttpXlsxSink(res, now);
  let result = "OK";
  let errorCode: string | undefined;
  try {
    await exportAnalytics(query, now, sink, abort.signal, options.hooks, stats);
  } catch (err) {
    result = err instanceof ExportAborted ? err.reason : sink.started ? "INTERRUPTED" : "ERROR";
    errorCode = errorCodeOf(err);
    if (sink.started) sink.abort();
    else if (err instanceof ExportAborted) {
      if (err.reason === "TIMEOUT") next(serverBusy());
    } else next(err);
  } finally {
    clearTimeout(timer);
    // KHÔNG ghi dữ liệu cá nhân: chỉ id tài khoản, bộ lọc, số điểm, thời gian, kết quả
    logger[result === "OK" ? "info" : "warn"](
      {
        event: "analytics_export",
        userId,
        from: query.from,
        to: query.to,
        venueId: query.venueId ?? null,
        sportId: query.sportId ?? null,
        points: stats.rows,
        ms: Math.round(performance.now() - began),
        result,
        ...(errorCode === undefined || result === "OK" ? {} : { errorCode }),
      },
      "analytics_export",
    );
  }
};

export const createExportHandler =
  (options: AnalyticsExportRouteOptions = DEFAULT_EXPORT_ROUTE_OPTIONS): RequestHandler =>
  async (req, res, next) => {
    // Nhận quyền sở hữu khoá NGAY: chỉ nhả ở finally, sau khi việc xuất đã settle
    const releaseLock = takeExportLock(res);
    try {
      await runExport(req, res, next, options);
    } finally {
      releaseLock();
    }
  };

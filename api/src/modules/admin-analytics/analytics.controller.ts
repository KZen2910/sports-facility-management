import type { NextFunction, Request, RequestHandler, Response } from "express";
import { NO_STORE, sendJson } from "../../lib/http";
import { logger } from "../../lib/logger";
import { takeExportLock } from "../admin-exports/exports.lock";
import { runExport } from "../admin-exports/exports.run";
import { EXPORT_TIMEOUT_MS } from "../admin-exports/exports.schema";
import { ExportAborted } from "../admin-exports/xlsxWriter";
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

// ----- A6 xuất Excel (design 2.10): khung chạy chung với admin-exports (exports.run.ts) -----

export type AnalyticsExportRouteOptions = { timeoutMs: number; hooks?: AnalyticsExportHooks };
export const DEFAULT_EXPORT_ROUTE_OPTIONS: AnalyticsExportRouteOptions = {
  timeoutMs: EXPORT_TIMEOUT_MS,
};

type AnalyticsExportResult = "OK" | "CLIENT_CLOSED" | "TIMEOUT" | "INTERRUPTED" | "ERROR";

const classify = (err: unknown, started: boolean): AnalyticsExportResult => {
  if (err instanceof ExportAborted) return err.reason;
  return started ? "INTERRUPTED" : "ERROR";
};

const runAnalyticsExport = (
  req: Request,
  res: Response,
  next: NextFunction,
  options: AnalyticsExportRouteOptions,
): Promise<void> => {
  const query = req.validated?.query as ExportQuery;
  const stats: AnalyticsExportStats = { rows: 0 };
  return runExport<AnalyticsExportResult>(req, res, next, {
    timeoutMs: options.timeoutMs,
    ok: "OK",
    classify,
    execute: ({ userId, now, sink, signal }) =>
      exportAnalytics(query, userId, now, sink, signal, options.hooks, stats),
    // KHÔNG ghi dữ liệu cá nhân: chỉ id tài khoản, bộ lọc, số điểm, thời gian, kết quả
    log: ({ userId, result, errorCode, ms }) =>
      logger[result === "OK" ? "info" : "warn"](
        {
          event: "analytics_export",
          userId,
          from: query.from,
          to: query.to,
          venueId: query.venueId ?? null,
          sportId: query.sportId ?? null,
          points: stats.rows,
          ms,
          result,
          ...(errorCode === undefined || result === "OK" ? {} : { errorCode }),
        },
        "analytics_export",
      ),
  });
};

export const createExportHandler =
  (options: AnalyticsExportRouteOptions = DEFAULT_EXPORT_ROUTE_OPTIONS): RequestHandler =>
  async (req, res, next) => {
    // Nhận quyền sở hữu khoá NGAY: chỉ nhả ở finally, sau khi việc xuất đã settle
    const releaseLock = takeExportLock(res);
    try {
      await runAnalyticsExport(req, res, next, options);
    } finally {
      releaseLock();
    }
  };

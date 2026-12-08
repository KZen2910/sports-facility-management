import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../../config/env";
import { createDemoCheck } from "../../lib/demoGuard";
import { AppError, unauthorized } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { isLockWaitTimeout, isTransactionTimeout } from "../../lib/prismaErrors";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import { contentDisposition } from "../admin-exports/exports.view";
import { isResponseClosed } from "../../lib/inFlightLock";
import { IMPORT_LIMITS, ImportFileError } from "./imports.messages";
import { remainingMs } from "./imports.deadline";
import { takeImportLock } from "./imports.lock";
import type { ConfirmInput } from "./imports.schema";
import {
  type ConfirmData,
  type ImportDeps,
  type PreviewResponse,
  type PreviewStats,
  DEFAULT_DEPS,
  confirmImport,
  previewImport,
  templateFor,
} from "./imports.service";

// Controller nhập Excel (design excel-import 3.1, 3.4, 3.5, 3.10): chỉ đọc request, gọi service, trả
// response và ghi MỘT dòng log `excel_import` cho mỗi lần xem trước / xác nhận. Log KHÔNG có nội dung
// ô, tên sân / môn, tên file hay previewId (AC-05.5): chỉ số đếm, id và mã kết quả.

export type ImportResult =
  | "OK"
  | "ROW_ERRORS"
  | "NO_CHANGES"
  | "NOT_XLSX"
  | "TOO_LARGE"
  | "UNREADABLE"
  | "TEMPLATE_MISMATCH"
  | "TOO_MANY_ROWS"
  | "EMPTY"
  | "TIMEOUT"
  | "STALE"
  | "EXPIRED"
  | "BUSY"
  | "ERROR";

const FILE_RESULT: Record<string, ImportResult> = {
  IMPORT_NOT_XLSX: "NOT_XLSX",
  IMPORT_FILE_TOO_LARGE: "TOO_LARGE",
  IMPORT_UNREADABLE: "UNREADABLE",
  IMPORT_TEMPLATE_MISMATCH: "TEMPLATE_MISMATCH",
  IMPORT_TOO_MANY_ROWS: "TOO_MANY_ROWS",
  IMPORT_EMPTY: "EMPTY",
  IMPORT_STALE: "STALE",
  IMPORT_PREVIEW_EXPIRED: "EXPIRED",
  IMPORT_IN_PROGRESS: "BUSY",
  SERVER_BUSY: "BUSY",
};

const resultOf = (err: unknown): ImportResult => {
  if (err instanceof ImportFileError && err.reason === "TIMEOUT") return "TIMEOUT";
  if (err instanceof AppError) return FILE_RESULT[err.code] ?? "ERROR";
  // Hết hạn chờ khoá (1205) / transaction (P2028): errorHandler trả 503 SERVER_BUSY
  if (isTransactionTimeout(err) || isLockWaitTimeout(err)) return "BUSY";
  return "ERROR";
};

type LogFields = {
  phase: "preview" | "confirm";
  userId: number;
  venueId: number | null;
  bytes: number | null;
  stats: Partial<PreviewStats>;
  courtsCreated?: number;
  courtsReplaced?: number;
  rulesWritten?: number;
  began: number;
  result: ImportResult;
};

const logImport = (f: LogFields) => {
  const line = {
    event: "excel_import",
    phase: f.phase,
    userId: f.userId,
    venueId: f.venueId,
    bytes: f.bytes,
    courtRows: f.stats.courtRows ?? null,
    priceRows: f.stats.priceRows ?? null,
    errorRows: f.stats.errorRows ?? null,
    courtsCreated: f.courtsCreated ?? null,
    courtsReplaced: f.courtsReplaced ?? null,
    rulesWritten: f.rulesWritten ?? null,
    ms: Math.round(performance.now() - f.began),
    result: f.result,
  };
  if (f.result === "ERROR" || f.result === "TIMEOUT") logger.warn(line, "excel_import");
  else logger.info(line, "excel_import");
};

const userIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

// Xem trước bị chặn TRƯỚC controller (sai Content-Type, quá 1 MB, khoá đọc đầy): vẫn ghi đúng một dòng
// log để theo dõi được; chỉ có số đếm, không có nội dung.
export const logPreviewRejected = (req: Request, result: ImportResult): void => {
  if (!req.user) return;
  const params = req.validated?.params as { venueId?: number } | undefined;
  const length = Number(req.headers["content-length"]);
  logImport({
    phase: "preview",
    userId: req.user.id,
    venueId: params?.venueId ?? null,
    bytes: Number.isFinite(length) ? length : null,
    stats: {},
    began: performance.now(),
    result,
  });
};

// ----- GET /venues/:venueId/template -----

export const templateHandler: RequestHandler = async (req, res, next) => {
  try {
    const { venueId } = req.validated?.params as { venueId: number };
    const { file, fileName } = await templateFor(venueId);
    res.status(200);
    res.setHeader("Content-Type", XLSX_MIME);
    res.setHeader("Content-Disposition", contentDisposition(fileName));
    // no-transform: proxy không nén hay gom buffer; xlsx vốn đã là zip
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Length", String(file.length));
    res.end(file);
  } catch (err) {
    next(err);
  }
};

// ----- POST /venues/:venueId/preview -----

export type PreviewRouteOptions = {
  timeoutMs: number;
  deps: ImportDeps;
  isDemo: (userId: number) => Promise<boolean>;
};
export const DEFAULT_PREVIEW_OPTIONS: PreviewRouteOptions = {
  timeoutMs: IMPORT_LIMITS.readTimeoutMs,
  deps: DEFAULT_DEPS,
  isDemo: createDemoCheck(env.DEMO_READONLY_EMAILS),
};

const runPreview = async (
  req: Request,
  res: Response,
  next: NextFunction,
  options: PreviewRouteOptions,
): Promise<void> => {
  let userId: number;
  try {
    userId = userIdOf(req);
  } catch (err) {
    return next(err);
  }
  const { venueId } = req.validated?.params as { venueId: number };
  const body: unknown = req.body;
  const file = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  const began = performance.now();

  // Hạn cứng tính từ lúc lấy khoá đọc (middleware startDeadline; thời gian chờ body đã bị trừ) cho
  // phần đọc file + truy vấn; client ngắt thì dừng ngay
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort("TIMEOUT"), remainingMs(req, options.timeoutMs));
  res.once("close", () => {
    clearTimeout(timer);
    if (!res.writableFinished) abort.abort("CLIENT_CLOSED");
  });
  if (isResponseClosed(res)) {
    clearTimeout(timer);
    abort.abort("CLIENT_CLOSED");
  }

  const stats: Partial<PreviewStats> = {};
  let result: ImportResult = "OK";
  try {
    const outcome = await previewImport(
      userId,
      venueId,
      file,
      abort.signal,
      (parsed) => {
        stats.courtRows = parsed.courtRows.length;
        stats.priceRows = parsed.priceRows.length;
      },
      options.deps,
    );
    result = outcome.result;
    Object.assign(stats, outcome.stats);
    // readOnly: tài khoản demo (cùng hàm kiểm với guard của confirm); có cả khi file có lỗi dòng
    const readOnly = await options.isDemo(userId);
    const data: PreviewResponse = { ...outcome.data, readOnly };
    res.status(200).json({ data });
  } catch (err) {
    result = resultOf(err);
    const closed = err instanceof ImportFileError && err.reason === "CLIENT_CLOSED";
    // Client đã đi: không còn ai nhận phản hồi
    if (!closed) next(err);
  } finally {
    clearTimeout(timer);
    logImport({
      phase: "preview",
      userId,
      venueId,
      bytes: file.length,
      stats,
      began,
      result,
    });
  }
};

export const createPreviewHandler =
  (options: PreviewRouteOptions = DEFAULT_PREVIEW_OPTIONS): RequestHandler =>
  async (req, res, next) => {
    // Nhận quyền sở hữu khoá NGAY khi controller chạy (giữa middleware khoá và đây còn validate và
    // express.raw): từ đây khoá chỉ nhả ở `finally`, sau khi việc đọc đã settle, dù client ngắt sớm.
    // Nếu client ngắt trước đó, listener `close` của middleware khoá đã nhả khoá (chưa có ai sở hữu).
    const releaseLock = takeImportLock(res);
    try {
      await runPreview(req, res, next, options);
    } finally {
      releaseLock();
    }
  };

// ----- POST /confirm -----

export const createConfirmHandler =
  (deps: Pick<ImportDeps, "store"> = DEFAULT_DEPS): RequestHandler =>
  async (req, res, next) => {
    let userId: number;
    try {
      userId = userIdOf(req);
    } catch (err) {
      return next(err);
    }
    const { previewId } = req.body as ConfirmInput;
    const began = performance.now();
    let data: ConfirmData | null = null;
    let result: ImportResult = "OK";
    try {
      data = await confirmImport(userId, previewId, deps);
      res.status(200).json({ data });
    } catch (err) {
      result = resultOf(err);
      next(err);
    } finally {
      logImport({
        phase: "confirm",
        userId,
        venueId: data?.venueId ?? null,
        bytes: null,
        stats: {},
        ...(data
          ? {
              courtsCreated: data.courtsCreated,
              courtsReplaced: data.courtsReplaced,
              rulesWritten: data.rulesWritten,
            }
          : {}),
        began,
        result,
      });
    }
  };

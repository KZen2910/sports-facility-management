import express, { type ErrorRequestHandler, type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { createDemoCheck, createDemoReadonlyGuard } from "../../lib/demoGuard";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { XLSX_MIME } from "../admin-exports/xlsxWriter";
import {
  DEFAULT_PREVIEW_OPTIONS,
  type PreviewRouteOptions,
  createConfirmHandler,
  createPreviewHandler,
  logPreviewRejected,
  templateHandler,
} from "./imports.controller";
import { markDeadlineStart } from "./imports.deadline";
import { type ImportLock, importLock as defaultLock } from "./imports.lock";
import { IMPORT_LIMITS, IMPORT_MESSAGES, ImportFileError } from "./imports.messages";
import { importLimiter as defaultLimiter } from "./imports.rateLimit";
import { confirmSchema, venueParamSchema } from "./imports.schema";
import { type PreviewStore, previewStore } from "./imports.store";
import { DEFAULT_DEPS } from "./imports.service";

// Nhập sân con và bảng giá từ Excel (design excel-import 3.1):
//   router.use(noStore, requireAuth, requireRole(ADMIN))   ← vai trò TRƯỚC mọi thứ khác (BR-01)
//   GET  /venues/:venueId/template → validate(params) → template
//   POST /venues/:venueId/preview  → limiter → khoá đọc → startDeadline → validate(params) → readXlsxBody → preview
//   POST /confirm                  → demoReadonly → limiter → validate(body) → confirm
// Nhận limiter / khoá / kho / hạn giờ làm tham số để test dựng router nhỏ.

// inflate: false → body có Content-Encoding (gzip, deflate, br) bị body-parser từ chối 415 thay vì được
// giải nén (xlsx vốn đã là zip; bom nén sẽ qua mặt trần 1 MB)
const rawParser = express.raw({
  type: XLSX_MIME,
  limit: IMPORT_LIMITS.maxFileBytes,
  inflate: false,
});

const timedOut = new WeakSet<object>();
const DESTROY_GRACE_MS = 200;

// Hạn 10 giây bắt đầu NGAY khi lấy được khoá đọc. Body chưa tải xong khi hết hạn → 422
// IMPORT_UNREADABLE (reason TIMEOUT, log result TIMEOUT), đóng kết nối sau khi trả lời; khoá được nhả
// vì response `close`. Body đã xong thì hạn còn lại giao cho controller (imports.deadline.ts).
export const startDeadline =
  (timeoutMs: number): RequestHandler =>
  (req, res, next) => {
    markDeadlineStart(req);
    const timer = setTimeout(() => {
      if (req.complete || res.headersSent || res.writableEnded) return;
      timedOut.add(req);
      const err = new ImportFileError("IMPORT_UNREADABLE", "TIMEOUT");
      logPreviewRejected(req, "TIMEOUT");
      res.setHeader("Connection", "close");
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      // Chờ ngắn cho client kịp đọc phản hồi rồi mới ngắt: destroy ngay khi client còn đang gửi dở có
      // thể gây RST và làm client mất luôn phản hồi.
      res.once("finish", () => setTimeout(() => req.destroy(), DESTROY_GRACE_MS).unref());
    }, timeoutMs);
    res.once("close", () => clearTimeout(timer));
    next();
  };

// Nhận body xlsx thô (≤ 1 MB, không ghi đĩa). Sai Content-Type → 415 mà KHÔNG đọc body; quá cỡ → 413
// (body-parser kiểm Content-Length trước khi đọc, và đếm byte khi chunked).
export const readXlsxBody: RequestHandler = (req, res, next) => {
  if (!req.is(XLSX_MIME)) {
    logPreviewRejected(req, "NOT_XLSX");
    return next(new ImportFileError("IMPORT_NOT_XLSX"));
  }
  rawParser(req, res, (err?: unknown) => {
    // Hết hạn chờ body: đã trả lời và đóng kết nối, không chạy tiếp
    if (timedOut.has(req)) return;
    if (err === undefined || err === null) return next();
    const status = typeof err === "object" && "status" in err ? err.status : undefined;
    const type = typeof err === "object" && "type" in err ? err.type : undefined;
    if (status === 413 || type === "entity.too.large") {
      logPreviewRejected(req, "TOO_LARGE");
      return next(new ImportFileError("IMPORT_FILE_TOO_LARGE"));
    }
    if (status === 415) {
      // Content-Encoding không được nhận (inflate: false)
      logPreviewRejected(req, "NOT_XLSX");
      return next(new ImportFileError("IMPORT_NOT_XLSX"));
    }
    next(err);
  });
};

// Lỗi trả về TRƯỚC khi đọc hết body (403 khách, 415, 413, 429...): nếu đóng kết nối khi body còn dang
// dở thì client (nhất là `Connection: close`) nhận ECONNRESET và mất luôn phản hồi, hoặc treo tới khi
// hết giờ keep-alive. Rút nốt body bỏ đi (không đọc, không phân tích, không ghi đâu) trong tối đa
// DRAIN_MS rồi mới trả lỗi. Body vẫn không bao giờ được tới express.raw ở các đường lỗi này.
export const DRAIN_MS = 2_000;
export const drainThenFail: ErrorRequestHandler = (err, req, _res, next) => {
  // Chỉ rút body của request đã đăng nhập (401 không được giữ kết nối thêm 2 giây)
  if (!req.user || req.complete || req.destroyed) return next(err);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    req.off("end", finish);
    req.off("close", finish);
    req.off("error", finish);
    next(err);
  };
  const timer = setTimeout(finish, DRAIN_MS);
  req.once("end", finish);
  req.once("close", finish);
  req.once("error", finish);
  req.resume();
};

// Khoá đọc đầy (429 IMPORT_IN_PROGRESS / 503 SERVER_BUSY) cũng ghi một dòng log BUSY. Lúc này tham số
// đường dẫn chưa qua validate nên venueId lấy thẳng từ params nếu là số.
const busyLogged =
  (guard: RequestHandler): RequestHandler =>
  (req, res, next) =>
    guard(req, res, (err?: unknown) => {
      if (err !== undefined && err !== null) {
        const raw = Number(req.params["venueId"]);
        req.validated = {
          ...req.validated,
          params: { venueId: Number.isInteger(raw) ? raw : null },
        };
        logPreviewRejected(req, "BUSY");
      }
      next(err);
    });

export type ImportRouterOptions = {
  limiter?: RequestHandler;
  lock?: ImportLock;
  store?: PreviewStore;
  timeoutMs?: number;
  demoGuard?: RequestHandler;
  // Cờ `readOnly` của xem trước: cùng hàm kiểm với demoGuard mặc định (createDemoCheck)
  isDemo?: (userId: number) => Promise<boolean>;
};

export const createAdminImportRouter = ({
  limiter = defaultLimiter,
  lock = defaultLock,
  store = previewStore,
  timeoutMs = DEFAULT_PREVIEW_OPTIONS.timeoutMs,
  demoGuard = createDemoReadonlyGuard(env.DEMO_READONLY_EMAILS, IMPORT_MESSAGES.demoReadonly),
  isDemo = createDemoCheck(env.DEMO_READONLY_EMAILS),
}: ImportRouterOptions = {}) => {
  const deps = { ...DEFAULT_DEPS, store };
  const preview: PreviewRouteOptions = { timeoutMs, deps, isDemo };
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  router.get("/venues/:venueId/template", validate(venueParamSchema, "params"), templateHandler);
  router.post(
    "/venues/:venueId/preview",
    limiter,
    busyLogged(lock.middleware),
    startDeadline(timeoutMs),
    validate(venueParamSchema, "params"),
    readXlsxBody,
    createPreviewHandler(preview),
  );
  router.post("/confirm", demoGuard, limiter, validate(confirmSchema), createConfirmHandler(deps));
  router.use(drainThenFail);
  return router;
};

export const adminImportRouter = createAdminImportRouter();

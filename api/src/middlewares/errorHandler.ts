import type { NextFunction, Request, Response } from "express";
import { clearAuthCookie } from "../lib/authCookie";
import { AppError, serverBusy } from "../lib/errors";
import { reportError } from "../lib/errorReporter";
import { redactPath } from "../lib/httpLogger";
import { logger } from "../lib/logger";
import { isLockWaitTimeout, isTransactionTimeout } from "../lib/prismaErrors";

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: `Không có route ${req.method} ${req.path}` },
  });
};

type ClientError = { status: number; code: string; message: string };

// Lỗi khi đọc body (express.json / body-parser) theo chuẩn http-errors: có `status` 4xx và
// `expose: true`, nhiều loại có thêm `type` (ví dụ "entity.parse.failed"). Đây là lỗi của client
// (JSON hỏng, quá lớn, charset / nén không hỗ trợ, body nén hỏng), không phải 500.
const bodyClientError = (err: unknown): ClientError | undefined => {
  if (typeof err !== "object" || err === null) return undefined;
  const status = "status" in err && typeof err.status === "number" ? err.status : undefined;
  const expose = "expose" in err && err.expose === true;
  if (!status || !expose || status < 400 || status >= 500) return undefined;

  const type = "type" in err && typeof err.type === "string" ? err.type : undefined;
  if (type === "entity.parse.failed") {
    return {
      status: 400,
      code: "BAD_REQUEST",
      message: "Dữ liệu gửi lên không đúng định dạng JSON",
    };
  }
  if (status === 413) {
    return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên quá lớn" };
  }
  if (status === 415) {
    return {
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Định dạng dữ liệu gửi lên không được hỗ trợ",
    };
  }
  return { status: 400, code: "BAD_REQUEST", message: "Dữ liệu gửi lên không hợp lệ" };
};

// Lỗi Prisma có thể chứa tham số truy vấn (email, passwordHash...) trong message và meta.
// Chỉ log tên, mã, các giá trị meta đơn giản và vài dòng stack (không có dòng message).
const isPrismaError = (err: unknown): err is Error =>
  err instanceof Error && err.name.startsWith("PrismaClient");

const safeMeta = (meta: unknown): Record<string, unknown> | undefined => {
  if (typeof meta !== "object" || meta === null) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (/message/i.test(key)) continue;
    if (["string", "number", "boolean"].includes(typeof value)) out[key] = value;
    else if (Array.isArray(value) && value.every((v) => typeof v === "string")) out[key] = value;
  }
  return out;
};

const summarizePrismaError = (err: Error) => ({
  name: err.name,
  code: "code" in err ? err.code : undefined,
  meta: "meta" in err ? safeMeta(err.meta) : undefined,
  stack: (err.stack ?? "")
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .slice(0, 5)
    .join("\n"),
});

// Bản Error an toàn để gửi Sentry: tên + mã, stack ngắn; không có message gốc
const sanitizedPrismaError = (err: Error): Error => {
  const summary = summarizePrismaError(err);
  const code = typeof summary.code === "string" ? ` ${summary.code}` : "";
  const safe = new Error(`${summary.name}${code}`);
  safe.name = summary.name;
  safe.stack = [`${summary.name}: ${safe.message}`, summary.stack].join("\n");
  return safe;
};

// Chờ khoá dòng quá lâu (MySQL 1205) hoặc transaction quá thời gian (Prisma P2028): hệ thống đang
// bận, không phải lỗi code → 503 SERVER_BUSY để client thử lại (design pricing 2.10).
const busyReason = (err: unknown): string | undefined => {
  if (isTransactionTimeout(err)) return "transaction timeout (P2028)";
  if (isLockWaitTimeout(err)) return "lock wait timeout (1205)";
  return undefined;
};

// Đường dẫn đầy đủ (originalUrl: router con sửa req.path), bỏ query, che public_id phiên (T-1)
const logPath = (req: Request): string => redactPath(req.originalUrl.split("?")[0] ?? "");

// Middleware xử lý lỗi tập trung: phải có đủ 4 tham số để Express nhận ra.
export const errorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  // Lưới an toàn (excel-export 2.5 bước 6): đã gửi header (luồng file đang chạy dở) thì không còn
  // ghi được JSON; phá socket để client không nhận một phản hồi trông như đủ.
  // Vẫn là lỗi không lường trước: ghi log (tên / mã lỗi, method, đường dẫn – KHÔNG message gốc) và
  // báo Sentry như nhánh dưới, để không mất dấu lỗi chỉ vì response đã bắt đầu.
  if (res.headersSent) {
    const code =
      typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
        ? err.code
        : undefined;
    logger.warn(
      {
        errorName: err instanceof Error ? err.name : typeof err,
        ...(code === undefined ? {} : { errorCode: code }),
        method: req.method,
        path: logPath(req),
      },
      "Lỗi sau khi đã gửi header, phá kết nối",
    );
    reportError(isPrismaError(err) ? sanitizedPrismaError(err) : err);
    res.destroy();
    return;
  }
  if (err instanceof AppError) {
    // Phiên hỏng hoặc tài khoản không còn: luôn xoá cookie, dù lỗi ném từ requireAuth hay service.
    if (err.code === "SESSION_EXPIRED") clearAuthCookie(res);
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // Lỗi đọc body: không log (body có thể chứa mật khẩu).
  const clientError = bodyClientError(err);
  if (clientError) {
    return res
      .status(clientError.status)
      .json({ error: { code: clientError.code, message: clientError.message } });
  }

  const busy = busyReason(err);
  if (busy) {
    // Log gọn: lý do + method + đường dẫn (không query string, không message gốc chứa tham số)
    logger.warn(`[server-busy] ${busy}: ${req.method} ${logPath(req)}`);
    const e = serverBusy();
    return res.status(e.status).json({ error: { code: e.code, message: e.message } });
  }

  // Lỗi không lường trước: ghi log ở server, báo Sentry (nếu bật), không lộ chi tiết ra client.
  // Lỗi Prisma: chỉ gửi bản tóm tắt (message gốc có thể chứa tham số truy vấn).
  const reported = isPrismaError(err) ? sanitizedPrismaError(err) : err;
  logger.error(
    { err: isPrismaError(err) ? summarizePrismaError(err) : err },
    `Lỗi không lường trước: ${req.method} ${logPath(req)}`,
  );
  reportError(reported);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" },
  });
};

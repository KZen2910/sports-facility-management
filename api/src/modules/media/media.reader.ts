import type { Request, RequestHandler } from "express";
import multer from "multer";
import { AppError } from "../../lib/errors";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { logUploadRejected } from "./media.log";
import { MEDIA_MESSAGES } from "./media.messages";

// Đọc đúng MỘT file ảnh từ multipart/form-data vào bộ nhớ (design 2.3): multer memoryStorage, không
// ghi đĩa, chỉ nhận field `file`, không field chữ. filename và MIME của client bị bỏ qua (không được
// đọc ở đâu cả).

const fileRequired = () => new AppError(400, "MEDIA_FILE_REQUIRED", MEDIA_MESSAGES.fileRequired);
const tooLarge = () => new AppError(413, "MEDIA_FILE_TOO_LARGE", MEDIA_MESSAGES.fileTooLarge);

const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MEDIA_LIMITS.maxBytes,
    files: 1,
    fields: 0,
    parts: 1,
    fieldNameSize: 20,
    headerPairs: 20,
  },
}).single("file");

// Regex theo message của busboy (multer): có test TC-701 bảo vệ khi nâng cấp thư viện
const MALFORMED = /multipart|unexpected end of form|malformed|boundary/i;

const mapReadError = (err: unknown): unknown => {
  if (err instanceof multer.MulterError) {
    return err.code === "LIMIT_FILE_SIZE" ? tooLarge() : fileRequired();
  }
  if (err instanceof Error && MALFORMED.test(err.message)) return fileRequired();
  return err;
};

const timedOut = new WeakSet<object>();
const DESTROY_GRACE_MS = 200;

// Hết hạn chờ body (30 giây) → 408 MEDIA_UPLOAD_TIMEOUT, đóng kết nối sau khi trả lời. Khoá của
// tài khoản được nhả vì response `close`.
export const startBodyDeadline =
  (timeoutMs: number): RequestHandler =>
  (req, res, next) => {
    const timer = setTimeout(() => {
      if (req.complete || res.headersSent || res.writableEnded) return;
      timedOut.add(req);
      logUploadRejected(req, "MEDIA_UPLOAD_TIMEOUT");
      res.setHeader("Connection", "close");
      res
        .status(408)
        .json({ error: { code: "MEDIA_UPLOAD_TIMEOUT", message: MEDIA_MESSAGES.uploadTimeout } });
      res.once("finish", () => setTimeout(() => req.destroy(), DESTROY_GRACE_MS).unref());
    }, timeoutMs);
    res.once("close", () => clearTimeout(timer));
    // Body đã nhận xong thì hạn không còn ý nghĩa
    req.once("end", () => clearTimeout(timer));
    next();
  };

const contentLength = (req: Request): number | undefined => {
  const raw = req.headers["content-length"];
  if (typeof raw !== "string") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

export const readImageUpload: RequestHandler = (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    logUploadRejected(req, "MEDIA_FILE_REQUIRED");
    return next(fileRequired());
  }
  const length = contentLength(req);
  if (
    length !== undefined &&
    length > MEDIA_LIMITS.maxBytes + MEDIA_LIMITS.multipartOverheadBytes
  ) {
    logUploadRejected(req, "MEDIA_FILE_TOO_LARGE");
    return next(tooLarge());
  }
  parser(req, res, (err?: unknown) => {
    // Hết hạn chờ body: đã trả lời và đóng kết nối, không chạy tiếp
    if (timedOut.has(req)) return;
    if (err !== undefined && err !== null) {
      const mapped = mapReadError(err);
      if (mapped instanceof AppError) logUploadRejected(req, mapped.code);
      return next(mapped);
    }
    if (!req.file) {
      logUploadRejected(req, "MEDIA_FILE_REQUIRED");
      return next(fileRequired());
    }
    next();
  });
};

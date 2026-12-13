import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";

// Log mỗi request một dòng khi response xong (pino-http): method, đường dẫn, mã trạng thái, thời gian.
// - Không log body (có thể có mật khẩu): serializer chuẩn của pino-http không đọc body.
// - Header cookie / authorization / x-internal-key / x-client-ip / x-forwarded-for bị che bằng redact của logger; response chỉ ghi
//   mã trạng thái (không header, nên không có set-cookie).
// - Đường dẫn bỏ query string (có thể chứa từ khoá tìm kiếm, email lọc khách hàng...).
// - 5xx → error, 4xx → warn, còn lại → info. /api/health không log (CI, máy giám sát gọi liên tục).

const pathOnly = (url: string | undefined): string => (url ?? "").split("?")[0] ?? "";

// `public_id` phiên (DELETE /api/me/sessions/:id) là định danh để thu hồi, không để lại trong log (L-5)
const SESSION_PUBLIC_ID_PATH = /^(\/api\/me\/sessions\/)[^/]+/i;
export const redactPath = (path: string): string => path.replace(SESSION_PUBLIC_ID_PATH, "$1:id");

// Router con của Express sửa req.url (bỏ tiền tố mount); originalUrl giữ đường dẫn đầy đủ
const fullPath = (req: IncomingMessage): string =>
  redactPath(pathOnly((req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url));

// Luồng SSE công khai của lưới giờ: mỗi lần mở / xoay (~90 giây) sinh một dòng 200 cho mỗi tab, ghi
// info sẽ ngập log và cho thấy ai đang xem cụm nào (T-2): hạ xuống debug; lỗi vẫn warn / error.
const PUBLIC_STREAM_PATH = /^\/api\/venues\/[^/]+\/availability\/stream\/?$/i;

export const httpLogLevel = (req: IncomingMessage, res: ServerResponse, err?: Error) => {
  if (err || res.statusCode >= 500) return "error" as const;
  if (res.statusCode >= 400) return "warn" as const;
  if (res.statusCode < 300 && PUBLIC_STREAM_PATH.test(fullPath(req))) return "debug" as const;
  return "info" as const;
};

export const createHttpLogger = (logger: Logger) =>
  pinoHttp({
    logger,
    genReqId: () => randomUUID(),
    customLogLevel: httpLogLevel,
    autoLogging: { ignore: (req) => pathOnly(req.url) === "/api/health" },
    // Thông điệp gọn để đọc trên màn hình; chi tiết nằm trong req / res
    customSuccessMessage: (req, res) => `${req.method} ${fullPath(req)} ${res.statusCode}`,
    customErrorMessage: (req, res) => `${req.method} ${fullPath(req)} ${res.statusCode}`,
    serializers: {
      req: (req: { id: unknown; method: string; url: string; headers: unknown }) => ({
        id: req.id,
        method: req.method,
        url: redactPath(pathOnly(req.url)),
        headers: req.headers,
      }),
      // Chỉ mã trạng thái: header response (Helmet, CSP, set-cookie...) dài và không cần cho vận hành
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });

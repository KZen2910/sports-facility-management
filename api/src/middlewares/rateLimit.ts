import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env";

// Giới hạn số request theo IP. Vượt giới hạn → 429 cùng định dạng lỗi chung
// { error: { code: "TOO_MANY_REQUESTS", message } }.

// Server Next (web/) gọi API thay cho trình duyệt (rewrites /api/*, GET /api/auth/me khi render),
// nên req.ip là IP của server Next. Next gửi kèm:
//   x-internal-key: <INTERNAL_API_KEY>   x-client-ip: <IP người dùng>
// API chỉ tin x-client-ip khi khoá đúng; ngược lại đếm theo req.ip (giả header không lách được).
// Không log giá trị các header này.
export const INTERNAL_KEY_HEADER = "x-internal-key";
export const CLIENT_IP_HEADER = "x-client-ip";

// So sánh hằng thời gian. Băm SHA-256 trước để hai bên luôn cùng độ dài
// (timingSafeEqual ném lỗi khi khác độ dài, và so độ dài trước sẽ lộ độ dài khoá).
const sameSecret = (given: string, expected: string): boolean =>
  timingSafeEqual(
    createHash("sha256").update(given).digest(),
    createHash("sha256").update(expected).digest(),
  );

const singleHeader = (req: Request, name: string): string | undefined => {
  const value = req.headers[name];
  return typeof value === "string" ? value : undefined;
};

// Khoá đếm rate limit cho một request. IPv6 gom theo subnet /56 (mặc định của express-rate-limit v8).
export const clientKey = (
  req: Request,
  internalApiKey: string | undefined = env.INTERNAL_API_KEY,
): string => {
  if (internalApiKey) {
    const key = singleHeader(req, INTERNAL_KEY_HEADER);
    const clientIp = singleHeader(req, CLIENT_IP_HEADER)?.trim();
    if (key !== undefined && clientIp && isIP(clientIp) !== 0 && sameSecret(key, internalApiKey)) {
      return ipKeyGenerator(clientIp);
    }
  }
  return ipKeyGenerator(req.ip ?? "");
};

type RateLimiterOptions = {
  windowMs: number;
  limit: number;
  message: string;
  // true: chỉ đếm request thất bại (status >= 400), lần thành công không bị tính
  skipSuccessfulRequests?: boolean;
  // Khoá nội bộ để tin x-client-ip; mặc định env.INTERNAL_API_KEY (test truyền khoá riêng)
  internalApiKey?: string | undefined;
};

export const TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS";

export const createRateLimiter = ({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
  internalApiKey = env.INTERNAL_API_KEY,
}: RateLimiterOptions): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    keyGenerator: (req) => clientKey(req, internalApiKey),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({ error: { code: TOO_MANY_REQUESTS, message } });
    },
  });

// Giới hạn chung cho mọi route /api: 300 request / 15 phút / IP (nới khi NODE_ENV=test).
export const GLOBAL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 100_000 : 300,
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const globalLimiter = createRateLimiter(GLOBAL_LIMIT);

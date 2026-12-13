import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Request, RequestHandler, Response } from "express";
import { type Store, ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env";
import { relaxedLimit } from "../config/rateLimitRelax";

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

// Khoá đếm riêng cho request render của server Next (trang ISR, sitemap): có khoá nội bộ đúng
// nhưng KHÔNG gửi x-client-ip vì trang ISR không được đọc headers() (ADR-0006, design 2.8).
// Không trùng được với khoá IP (chuỗi IP không có chữ "-").
export const INTERNAL_RENDER_KEY = "internal-render";

// Khoá nội bộ ĐÚNG nhưng x-client-ip có mà sai định dạng (T-4, realtime-slots): không rơi về req.ip
// (là IP của server Next, dùng chung cho mọi người xem) mà dồn vào một khoá riêng, hạn mức thấp.
// Không trùng được với khoá IP (không có dấu ":" hay "." như IP; chữ "-" như INTERNAL_RENDER_KEY).
export const INTERNAL_BADIP_KEY = "internal-badip";
export const INTERNAL_BADIP_LIMIT = 60;

// Khoá đếm rate limit cho một request. IPv6 gom theo subnet /56 (mặc định của express-rate-limit v8).
// - khoá nội bộ đúng + x-client-ip hợp lệ → IP người dùng
// - khoá nội bộ đúng + không có header x-client-ip → "internal-render"
// - khoá nội bộ đúng + x-client-ip sai định dạng → "internal-badip" (hạn mức thấp, T-4)
// - còn lại (khoá sai / thiếu, API chưa cấu hình khoá) → req.ip
// `ipv6Subnet`: độ dài tiền tố IPv6 gom chung một khoá (mặc định /56; lưới giờ trống dùng /48 để một
// dải /48 = 256 khoá /56 không nhân hạn mức, review bảo mật TB của realtime-slots).
export const clientKey = (
  req: Request,
  internalApiKey: string | undefined = env.INTERNAL_API_KEY,
  ipv6Subnet = 56,
): string => {
  if (internalApiKey) {
    const key = singleHeader(req, INTERNAL_KEY_HEADER);
    const rawClientIp = req.headers[CLIENT_IP_HEADER];
    if (key !== undefined && sameSecret(key, internalApiKey)) {
      if (rawClientIp === undefined) return INTERNAL_RENDER_KEY;
      const clientIp = typeof rawClientIp === "string" ? rawClientIp.trim() : "";
      if (clientIp && isIP(clientIp) !== 0) return ipKeyGenerator(clientIp, ipv6Subnet);
      return INTERNAL_BADIP_KEY;
    }
  }
  return ipKeyGenerator(req.ip ?? "", ipv6Subnet);
};

// IP người dùng theo đúng luật tin cậy của clientKey (account-tabs design 9.4.7): khoá nội bộ đúng +
// x-client-ip hợp lệ → IP đó; còn lại req.ip (đã theo app.set("trust proxy")). undefined khi không có IP
// đáng tin (request render nội bộ không gửi x-client-ip, hoặc x-client-ip sai định dạng).
export const clientIp = (
  req: Request,
  internalApiKey: string | undefined = env.INTERNAL_API_KEY,
): string | undefined => {
  if (internalApiKey) {
    const key = singleHeader(req, INTERNAL_KEY_HEADER);
    if (key !== undefined && sameSecret(key, internalApiKey)) {
      const raw = req.headers[CLIENT_IP_HEADER];
      const value = typeof raw === "string" ? raw.trim() : "";
      return value && isIP(value) !== 0 ? value : undefined;
    }
  }
  return req.ip || undefined;
};

type RateLimiterOptions = {
  windowMs: number;
  limit: number;
  message: string;
  // true: chỉ đếm request thất bại (status >= 400), lần thành công không bị tính
  skipSuccessfulRequests?: boolean;
  // Khoá nội bộ để tin x-client-ip; mặc định env.INTERNAL_API_KEY (test truyền khoá riêng)
  internalApiKey?: string | undefined;
  // Hạn mức cho khoá "internal-render" (request render của server Next); mặc định bằng `limit`
  internalRenderLimit?: number;
  // Hạn mức cho khoá "internal-badip" (x-client-ip sai định dạng); mặc định bằng `limit`
  internalBadIpLimit?: number;
  // Khoá đếm riêng (ví dụ `user:<id>` cho đặt sân – design booking 2.3). Mặc định theo IP
  // (clientKey). Khi truyền keyGenerator, mọi khoá dùng chung hạn mức `limit`.
  keyGenerator?: (req: Request) => string;
  // Dùng cùng skipSuccessfulRequests: thế nào là "thành công" (không bị đếm). Mặc định của thư viện
  // là status < 400. Đổi mật khẩu chỉ đếm 422 INVALID_CURRENT_PASSWORD (design my-account 2.5).
  requestWasSuccessful?: (req: Request, res: Response) => boolean;
  // Kho đếm dùng chung với nơi khác (MCP đếm chung bộ đếm ghi Kanban, design mcp-server 3.8). Không
  // truyền → mỗi limiter có MemoryStore riêng như cũ.
  store?: Store;
};

export const TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS";

export const createRateLimiter = ({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
  internalApiKey = env.INTERNAL_API_KEY,
  internalRenderLimit = limit,
  internalBadIpLimit = limit,
  keyGenerator,
  requestWasSuccessful,
  store,
}: RateLimiterOptions): RequestHandler =>
  rateLimit({
    windowMs,
    limit: keyGenerator
      ? limit
      : (req) => {
          const key = clientKey(req, internalApiKey);
          if (key === INTERNAL_RENDER_KEY) return internalRenderLimit;
          return key === INTERNAL_BADIP_KEY ? internalBadIpLimit : limit;
        },
    skipSuccessfulRequests,
    // Không truyền khoá khi không có: giữ mặc định của thư viện cho limiter cũ (TC-074)
    ...(requestWasSuccessful ? { requestWasSuccessful } : {}),
    // Kho được chủ động dùng chung: tắt cảnh báo "store reuse" của thư viện cho limiter này
    ...(store ? { store, validate: { unsharedStore: false } } : {}),
    keyGenerator: keyGenerator ?? ((req) => clientKey(req, internalApiKey)),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      // Không để trình duyệt / CDN cache lỗi 429 (design venue-browse 2, Q-QA-11)
      res.set("Cache-Control", "no-store");
      res.status(options.statusCode).json({ error: { code: TOO_MANY_REQUESTS, message } });
    },
  });

// Hạn mức riêng của request render từ server Next (ADR-0006): cao hơn mức chung nhưng hữu hạn,
// để khoá nội bộ lỡ lộ vẫn bị chặn.
export const GLOBAL_USER_LIMIT = 300;
export const INTERNAL_RENDER_LIMIT = 3000;

// Giới hạn chung cho mọi route /api: 300 request / 15 phút / IP, 3000 cho "internal-render"
// (nới khi NODE_ENV=test).
export const GLOBAL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 100_000 : relaxedLimit(GLOBAL_USER_LIMIT),
  internalRenderLimit: env.NODE_ENV === "test" ? 100_000 : relaxedLimit(INTERNAL_RENDER_LIMIT),
  internalBadIpLimit: env.NODE_ENV === "test" ? 100_000 : INTERNAL_BADIP_LIMIT,
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const globalLimiter = createRateLimiter(GLOBAL_LIMIT);

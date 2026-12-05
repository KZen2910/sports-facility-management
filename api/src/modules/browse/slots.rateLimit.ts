import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { serverBusy } from "../../lib/errors";

// Bộ đếm riêng cho lưới giờ trống và luồng SSE của nó (design realtime-slots 2.3, TQ-1). Nếu lưới
// đếm vào mức chung 300 / 15 phút / IP thì một IP chung Wi-Fi (vài tab tự làm mới) làm cạn lượt và
// chặn luôn `POST /api/bookings` của người cùng IP. Lưu trong bộ nhớ, đếm theo IP (clientKey), cửa
// sổ cố định; NODE_ENV=test nới như các limiter khác, test 429 dựng router với limiter nhỏ.
const TEST_LIMIT = 100_000;

export const SLOTS_GRID_LIMIT_VALUE = 1500;
export const SLOTS_STREAM_LIMIT_VALUE = 60;

export const SLOTS_GRID_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(SLOTS_GRID_LIMIT_VALUE),
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const SLOTS_STREAM_LIMIT = {
  windowMs: 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(SLOTS_STREAM_LIMIT_VALUE),
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

// Khoá đếm: IPv6 gom theo /48 (không phải /56 mặc định). Một dải /48 có 256 khoá /56 nên mỗi dải nhân
// 256 × 1500 / 15 phút ≈ 427 request / giây > thông lượng ~290 request / giây của một tiến trình;
// /48 là cấp cấp phát thường gặp cho một khách hàng nên chặn được việc nhân khoá (review bảo mật TB).
export const SLOTS_IPV6_SUBNET = 48;
export const slotsKey = (req: Request): string => clientKey(req, undefined, SLOTS_IPV6_SUBNET);

export const createSlotsGridLimiter = (limit: number = SLOTS_GRID_LIMIT.limit) =>
  createRateLimiter({ ...SLOTS_GRID_LIMIT, limit, keyGenerator: slotsKey });

export const createSlotsStreamLimiter = (limit: number = SLOTS_STREAM_LIMIT.limit) =>
  createRateLimiter({ ...SLOTS_STREAM_LIMIT, limit, keyGenerator: slotsKey });

// Trần TOÀN TIẾN TRÌNH cho GET /availability (review bảo mật TB): bộ đếm theo IP không ngăn nhiều IP
// cùng đòi lưới. Quá AVAILABILITY_MAX_INFLIGHT request đang chạy → 503 SERVER_BUSY ngay (không vào
// hàng chờ pool DB); web đã có fallback quay về tự làm mới mỗi 60 giây.
export const AVAILABILITY_MAX_INFLIGHT = 100;

export const createInflightGate = (max: number = AVAILABILITY_MAX_INFLIGHT) => {
  let inflight = 0;
  const handler: RequestHandler = (_req, res, next) => {
    if (inflight >= max) {
      next(serverBusy());
      return;
    }
    inflight++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inflight--;
    };
    // `close` luôn phát khi response xong hoặc client ngắt; `finish` để trả chỗ sớm nhất có thể
    res.once("finish", release);
    res.once("close", release);
    next();
  };
  return Object.assign(handler, { inflight: () => inflight });
};

export const availabilityGate = createInflightGate();

export const slotsGridLimiter = createSlotsGridLimiter();
export const slotsStreamLimiter = createSlotsStreamLimiter();

// Đường dẫn tương đối với mount "/api"; `i`: Express không phân biệt hoa thường, `/` cuối được chấp nhận
const GRID_PATH = /^\/venues\/[^/]+\/availability\/?$/i;
const STREAM_PATH = /^\/venues\/[^/]+\/availability\/stream\/?$/i;

export type SlotsPathKind = "grid" | "stream" | null;

// Chỉ GET (HEAD của luồng bị route trả 405, HEAD khác theo mức chung)
export const slotsPathKind = (req: Pick<Request, "method" | "path">): SlotsPathKind => {
  if (req.method !== "GET") return null;
  if (GRID_PATH.test(req.path)) return "grid";
  if (STREAM_PATH.test(req.path)) return "stream";
  return null;
};

// Bọc NGOÀI withSessionIpLimit ở "/api": lưới và luồng dùng bộ đếm riêng, KHÔNG tính vào mức chung;
// đường dẫn khác chuyển nguyên cho `next` (hành vi cũ không đổi).
export const withSlotsIpLimit =
  (
    next: RequestHandler,
    grid: RequestHandler = slotsGridLimiter,
    stream: RequestHandler = slotsStreamLimiter,
  ): RequestHandler =>
  (req, res, nextFn) => {
    const kind = slotsPathKind(req);
    if (kind === "grid") return grid(req, res, nextFn);
    if (kind === "stream") return stream(req, res, nextFn);
    return next(req, res, nextFn);
  };

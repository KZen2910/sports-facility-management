import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { createRateLimiter } from "../../middlewares/rateLimit";

// Bộ đếm riêng cho lưới giờ trống và luồng SSE của nó (design realtime-slots 2.3, TQ-1). Nếu lưới
// đếm vào mức chung 300 / 15 phút / IP thì một IP chung Wi-Fi (vài tab tự làm mới) làm cạn lượt và
// chặn luôn `POST /api/bookings` của người cùng IP. Lưu trong bộ nhớ, đếm theo IP (clientKey), cửa
// sổ cố định; NODE_ENV=test nới như các limiter khác, test 429 dựng router với limiter nhỏ.
const TEST_LIMIT = 100_000;

export const SLOTS_GRID_LIMIT_VALUE = 1500;
export const SLOTS_STREAM_LIMIT_VALUE = 60;

export const SLOTS_GRID_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : SLOTS_GRID_LIMIT_VALUE,
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const SLOTS_STREAM_LIMIT = {
  windowMs: 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : SLOTS_STREAM_LIMIT_VALUE,
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const createSlotsGridLimiter = (limit: number = SLOTS_GRID_LIMIT.limit) =>
  createRateLimiter({ ...SLOTS_GRID_LIMIT, limit });

export const createSlotsStreamLimiter = (limit: number = SLOTS_STREAM_LIMIT.limit) =>
  createRateLimiter({ ...SLOTS_STREAM_LIMIT, limit });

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

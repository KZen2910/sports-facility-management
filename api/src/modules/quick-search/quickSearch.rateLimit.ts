import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { sessionUserId } from "../staff/staff.rateLimit";

// Rate limit của GET /api/quick-search theo TÀI KHOẢN (design ux-power 2.10, 2.11): 60 / phút.
// Đặt SAU requireRole (khách 403 không tiêu lượt). Web debounce 250 ms nên một người gõ bình thường
// chỉ vài lượt / phút. Chống lạm dụng tài nguyên (LIKE trên users) chứ không phải chống dò mật khẩu,
// nên nới theo relaxedLimit khi E2E_RELAX_RATE_LIMIT (E2E dùng chung tài khoản), như staff.rateLimit.ts.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createQuickSearchRouter({ limiter })).

export const QUICK_SEARCH_USER_LIMIT = 60;

export const QUICK_SEARCH_LIMIT = {
  windowMs: 60_000,
  limit: env.NODE_ENV === "test" ? 1000 : relaxedLimit(QUICK_SEARCH_USER_LIMIT),
  message: "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút",
} as const;

// Tiền tố riêng để không chung bộ đếm với limiter khác
export const quickSearchRateKey = (req: Request): string =>
  req.user ? `quick-search:user:${req.user.id}` : clientKey(req);

export const createQuickSearchLimiter = (limit: number = QUICK_SEARCH_LIMIT.limit) =>
  createRateLimiter({ ...QUICK_SEARCH_LIMIT, limit, keyGenerator: quickSearchRateKey });

export const quickSearchLimiter = createQuickSearchLimiter();

// Trần IP RIÊNG cho request /api/quick-search có phiên hợp lệ (review bảo mật TB-2): không đếm vào mức
// chung 300 / 15 phút / IP, để Nhân viên / Quản lý chung Wi-Fi không chặn nhau và không kéo 429 sang
// các API dùng mức chung. Tài khoản vẫn bị 60 / phút (quickSearchLimiter); trần IP chặn tổng khi một
// IP tạo nhiều tài khoản. 1500 / 15 phút như trần /api/staff.
export const QUICK_SEARCH_IP_LIMIT_VALUE = 1500;

export const QUICK_SEARCH_IP_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 100_000 : relaxedLimit(QUICK_SEARCH_IP_LIMIT_VALUE),
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const createQuickSearchIpLimiter = (limit: number = QUICK_SEARCH_IP_LIMIT.limit) =>
  createRateLimiter({ ...QUICK_SEARCH_IP_LIMIT, limit });

export const quickSearchIpLimiter = createQuickSearchIpLimiter();

// Đường dẫn tương đối với mount "/api"
const QUICK_SEARCH_PATH = /^\/quick-search(?:\/|$)/i;

export const isQuickSearchSessionRequest = (req: Request): boolean =>
  QUICK_SEARCH_PATH.test(req.path) && sessionUserId(req) !== null;

export const withQuickSearchIpLimit =
  (next: RequestHandler, quickSearchIp: RequestHandler = quickSearchIpLimiter): RequestHandler =>
  (req, res, done) =>
    isQuickSearchSessionRequest(req) ? quickSearchIp(req, res, done) : next(req, res, done);

import type { Request, RequestHandler } from "express";
import { AppError } from "../../lib/errors";
import { TOO_MANY_REQUESTS, clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { addDaysToDateString, vietnamDateString, vietnamDayStartUtc } from "../../utils/time";
import {
  MCP_BAD_TOKEN_PER_15_MIN,
  MCP_IP_PER_15_MIN,
  MCP_MESSAGES,
  MCP_TOKEN_PER_MINUTE,
  MCP_USER_PER_DAY,
  limitOf,
} from "./mcp.config";
import { getPrincipal } from "./mcp.types";

// Giới hạn của /api/mcp (design mcp-server 3.6, BR-08). Tất cả lưu trong bộ nhớ (1 instance, như các
// limiter khác). NODE_ENV=test nới các giá trị mặc định; test 429 truyền giá trị thật vào createMcpRouter.

// ----- 3. Token sai: chỉ đếm 401, theo IP (clientKey) -----
// skipSuccessfulRequests + requestWasSuccessful: mọi status khác 401 (kể cả 429 của chính nó, 200,
// 403…) được trả lại lượt, nên người dùng đúng token chung IP với Anthropic không bị ảnh hưởng.
export const createMcpBadTokenLimiter = (limit: number = limitOf(MCP_BAD_TOKEN_PER_15_MIN)) =>
  createRateLimiter({
    windowMs: 15 * 60_000,
    limit,
    message: MCP_MESSAGES.tooManyCalls,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  });

// ----- 5. Theo token: 60 / phút -----
export const mcpTokenKey = (req: Request): string => {
  const principal = getPrincipal(req.res);
  return principal ? `mcp:token:${principal.tokenId}` : clientKey(req);
};

export const createMcpTokenLimiter = (limit: number = limitOf(MCP_TOKEN_PER_MINUTE)) =>
  createRateLimiter({
    windowMs: 60_000,
    limit,
    message: MCP_MESSAGES.tooManyCalls,
    keyGenerator: mcpTokenKey,
  });

// ----- 6. Theo người: 1.000 / ngày VN (đặt lại 00:00 giờ VN), đếm mọi request MCP (TQ-6) -----
export class McpDailyQuota {
  private day = "";
  private counts = new Map<number, number>();

  constructor(private readonly limit: number = limitOf(MCP_USER_PER_DAY)) {}

  // Sang ngày VN mới thì bỏ sạch bộ đếm cũ (không rò bộ nhớ)
  private roll(now: Date): void {
    const today = vietnamDateString(now);
    if (today !== this.day) {
      this.day = today;
      this.counts = new Map();
    }
  }

  // Đồng bộ (không await xen giữa): true = còn lượt và ĐÃ giữ lượt; false = hết lượt trong ngày
  take(userId: number, now: Date): boolean {
    this.roll(now);
    const used = this.counts.get(userId) ?? 0;
    if (used >= this.limit) return false;
    this.counts.set(userId, used + 1);
    return true;
  }

  used(userId: number, now: Date): number {
    this.roll(now);
    return this.counts.get(userId) ?? 0;
  }

  // 00:00 giờ VN của ngày kế tiếp (lúc lượt mở lại)
  resetAt(now: Date): Date {
    return vietnamDayStartUtc(addDaysToDateString(vietnamDateString(now), 1));
  }
}

export const createMcpDailyQuota = (quota: McpDailyQuota = new McpDailyQuota()): RequestHandler => {
  return (req, res, next) => {
    const principal = getPrincipal(res);
    if (principal && !quota.take(principal.userId, new Date())) {
      throw new AppError(429, TOO_MANY_REQUESTS, MCP_MESSAGES.tooManyCalls);
    }
    next();
  };
};

// ----- Trần IP riêng của /api/mcp thay mức chung 300 / 15 phút (design 3.1) -----
export const createMcpIpLimiter = (limit: number = limitOf(MCP_IP_PER_15_MIN)) =>
  createRateLimiter({ windowMs: 15 * 60_000, limit, message: MCP_MESSAGES.tooManyCalls });

export const mcpIpLimiter = createMcpIpLimiter();

// Đường dẫn tương đối với mount "/api": "/mcp" và "/mcp/…" (Express không phân biệt hoa thường)
const MCP_PATH = /^\/mcp(\/|$)/i;

// Bọc NGOÀI các withXxxIpLimit ở "/api": mọi request tới /api/mcp (cả GET / DELETE bị 405) dùng trần IP
// riêng 1.500 / 15 phút thay vì mức chung; đường dẫn khác chuyển nguyên cho `next`. Lý do: người dùng
// connector Claude.ai cùng đi ra từ dải IP của Anthropic (design 8).
export const withMcpIpLimit =
  (next: RequestHandler, mcpIp: RequestHandler = mcpIpLimiter): RequestHandler =>
  (req, res, nextFn) =>
    MCP_PATH.test(req.path) ? mcpIp(req, res, nextFn) : next(req, res, nextFn);

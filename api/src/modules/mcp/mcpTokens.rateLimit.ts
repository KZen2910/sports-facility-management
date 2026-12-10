import type { Request, RequestHandler } from "express";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { MCP_MANAGE_PER_HOUR, MCP_MESSAGES, limitOf } from "./mcp.config";

// Tạo / thu hồi token: 10 lần / giờ / TÀI KHOẢN, chung một bộ đếm cho POST và DELETE (design 3.3–3.4).
// Gắn sau requireAuth. Lưu trong bộ nhớ; NODE_ENV=test nới, test 429 dựng router với limiter thật.
export const mcpManageKey = (req: Request): string =>
  req.user ? `mcp-tokens:user:${req.user.id}` : clientKey(req);

export const createMcpManageLimiter = (
  limit: number = limitOf(MCP_MANAGE_PER_HOUR),
): RequestHandler =>
  createRateLimiter({
    windowMs: 60 * 60_000,
    limit,
    message: MCP_MESSAGES.tooManyManage,
    keyGenerator: mcpManageKey,
  });

export const mcpManageLimiter = createMcpManageLimiter();

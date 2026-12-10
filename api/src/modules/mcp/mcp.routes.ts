import { type RequestHandler, Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { noStore } from "../../lib/http";
import { mcpAuth, touchLastUsed } from "./mcp.auth";
import { mcpGate, mcpPostOnly } from "./mcp.gate";
import {
  createMcpBadTokenLimiter,
  createMcpDailyQuota,
  createMcpTokenLimiter,
} from "./mcp.rateLimit";
import { createMcpServer } from "./mcp.server";
import { getPrincipal } from "./mcp.types";

// POST /api/mcp (design mcp-server 3.1, 3.6). Thứ tự middleware:
//   noStore → mcpGate (công tắc + Origin) → mcpPostOnly (GET / DELETE → 405, không xét token) →
//   mcpBadTokenLimiter → mcpAuth → mcpTokenLimiter → mcpDailyQuota → handler
// Không dùng cookie, không requireAuth: danh tính CHỈ từ token (Bearer).
export type McpRouterOptions = {
  badTokenLimiter?: RequestHandler;
  tokenLimiter?: RequestHandler;
  dailyQuota?: RequestHandler;
};

// Không trạng thái: MỘT Server + MỘT transport cho mỗi POST, đóng khi response đóng; chỉ trả JSON
// (enableJsonResponse), không có luồng SSE, không có Mcp-Session-Id. Không giữ gì trong bộ nhớ giữa các request.
const handle: RequestHandler = async (req, res) => {
  const principal = getPrincipal(res);
  if (!principal) throw new Error("mcpAuth chưa chạy");
  await touchLastUsed(principal);
  const server = createMcpServer(principal);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
};

export const createMcpRouter = ({
  badTokenLimiter = createMcpBadTokenLimiter(),
  tokenLimiter = createMcpTokenLimiter(),
  dailyQuota = createMcpDailyQuota(),
}: McpRouterOptions = {}) => {
  const router = Router();
  router.use(noStore, mcpGate);
  router.all("/", mcpPostOnly, badTokenLimiter, mcpAuth, tokenLimiter, dailyQuota, handle);
  return router;
};

export const mcpRouter = createMcpRouter();

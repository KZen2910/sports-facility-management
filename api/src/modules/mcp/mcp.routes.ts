import { type RequestHandler, Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { noStore } from "../../lib/http";
import { MCP_MESSAGES } from "./mcp.config";
import { mcpAuth, touchLastUsed } from "./mcp.auth";
import { mcpGate, mcpPostOnly } from "./mcp.gate";
import {
  type McpAuthGuard,
  createMcpBadTokenGuard,
  createMcpDailyQuota,
  createMcpTokenLimiter,
} from "./mcp.rateLimit";
import { createMcpServer } from "./mcp.server";
import { getPrincipal } from "./mcp.types";

// POST /api/mcp (design mcp-server 3.1, 3.6). Thứ tự middleware:
//   noStore → mcpGate (công tắc + Origin) → mcpPostOnly (GET / DELETE → 405, không xét token) →
//   badTokenGuard(mcpAuth) → mcpTokenLimiter → mcpDailyQuota → rejectBatch → handler
// badTokenGuard bọc mcpAuth (chỉ đếm khi xác thực thất bại, token đúng không bao giờ bị chặn; M2).
// rejectBatch đặt SAU hai bộ đếm: request batch vẫn tính vào 60 / phút và 1.000 / ngày, và chỉ người
// đã xác thực mới thấy lỗi 400 (M1).
// Không dùng cookie, không requireAuth: danh tính CHỈ từ token (Bearer).
export type McpRouterOptions = {
  badTokenGuard?: McpAuthGuard;
  tokenLimiter?: RequestHandler;
  dailyQuota?: RequestHandler;
};

// JSON-RPC batch (mảng message) bị từ chối: spec MCP 2025-06-18 bỏ batch, và một HTTP request mang tới
// 100 message sẽ vượt giới hạn 60 / phút / token và 1.000 / ngày (đếm theo request HTTP).
const rejectBatch: RequestHandler = (req, res, next) => {
  if (Array.isArray(req.body)) {
    res.status(400).json({
      jsonrpc: "2.0",
      error: { code: -32600, message: MCP_MESSAGES.batchNotSupported },
      id: null,
    });
    return;
  }
  next();
};

// Không trạng thái: MỘT Server + MỘT transport cho mỗi POST, đóng khi response đóng; chỉ trả JSON
// (enableJsonResponse), không có luồng SSE, không có Mcp-Session-Id. Không giữ gì trong bộ nhớ giữa các request.
const handle: RequestHandler = async (req, res) => {
  const principal = getPrincipal(res);
  if (!principal) throw new Error("mcpAuth chưa chạy");
  void touchLastUsed(principal); // không chặn request; hàm tự bắt lỗi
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
  badTokenGuard = createMcpBadTokenGuard(),
  tokenLimiter = createMcpTokenLimiter(),
  dailyQuota = createMcpDailyQuota(),
}: McpRouterOptions = {}) => {
  const router = Router();
  router.use(noStore, mcpGate);
  router.all(
    "/",
    mcpPostOnly,
    badTokenGuard(mcpAuth),
    tokenLimiter,
    dailyQuota,
    rejectBatch,
    handle,
  );
  return router;
};

export const mcpRouter = createMcpRouter();

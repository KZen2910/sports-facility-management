import type { RequestHandler } from "express";
import { env } from "../../config/env";
import { AppError, methodNotAllowed } from "../../lib/errors";
import { MCP_MESSAGES } from "./mcp.config";

// Cổng của /api/mcp (design mcp-server 3.6, bước 1–2):
//   1. MCP_ENABLED=false → 503 MCP_DISABLED (chạy đầu tiên, không lộ gì khác).
//   2. Header Origin: CÓ mà không thuộc env.allowedOrigins → 403 FORBIDDEN_ORIGIN (spec MCP 2025-11-25:
//      server PHẢI kiểm Origin để chống DNS rebinding). KHÔNG có Origin (Claude Code, connector, VS Code
//      không gửi) → cho qua.
export const mcpGate: RequestHandler = (req, _res, next) => {
  if (!env.MCP_ENABLED) throw new AppError(503, "MCP_DISABLED", MCP_MESSAGES.disabled);
  const origin = req.headers.origin;
  if (origin !== undefined && !env.allowedOrigins.includes(origin)) {
    throw new AppError(403, "FORBIDDEN_ORIGIN", MCP_MESSAGES.forbiddenOrigin);
  }
  next();
};

// GET / DELETE: LUÔN 405 + Allow: POST, có token hay không, token đúng hay sai (không xét token, không
// đi qua bộ đếm token sai). Không có luồng SSE, không có session để xoá; spec cho phép 405 (AC-02.7).
export const mcpPostOnly: RequestHandler = (req, res, next) => {
  if (req.method === "POST") return next();
  res.set("Allow", "POST");
  throw methodNotAllowed();
};

import type { Request, Response } from "express";
import { env } from "../../config/env";
import { unauthorized } from "../../lib/errors";
import { MCP_MAX_ACTIVE_TOKENS } from "./mcp.config";
import * as service from "./mcpTokens.service";
import type { CreateMcpTokenBody } from "./mcpTokens.schema";

// Controller chỉ đọc request và trả response (design mcp-server 3.2–3.4). userId lấy từ phiên.

const userIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

export const list = async (req: Request, res: Response) => {
  const tokens = await service.listTokens(userIdOf(req));
  res.json({
    data: { tokens },
    meta: { enabled: env.MCP_ENABLED, maxActive: MCP_MAX_ACTIVE_TOKENS },
  });
};

export const create = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const result = await service.createToken(req.user.id, req.body as CreateMcpTokenBody, {
    tokenVersion: req.user.tokenVersion,
    enabled: env.MCP_ENABLED,
  });
  res.status(201).json({ data: result });
};

export const revoke = async (req: Request, res: Response) => {
  const userId = userIdOf(req);
  await service.revokeToken(userId, (req.validated?.params as { id: number }).id);
  res.status(204).end();
};

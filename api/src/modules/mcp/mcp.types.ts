import type { Response } from "express";
import type { McpTokenScope, Role } from "../../generated/prisma/enums";

// Danh tính của một request /api/mcp: lấy từ token + DB ở mcpAuth, KHÔNG nằm trong req.user / req.auth
// (để token không đi vào đâu khác). Vai trò đọc từ users mỗi request (ADR-0024).
export type McpPrincipal = {
  tokenId: number;
  userId: number;
  role: Role;
  scope: McpTokenScope;
};

export const setPrincipal = (res: Response, principal: McpPrincipal): void => {
  res.locals["mcp"] = principal;
};

export const getPrincipal = (res: Response | undefined): McpPrincipal | undefined => {
  const value: unknown = res?.locals["mcp"];
  if (typeof value !== "object" || value === null) return undefined;
  if (!("tokenId" in value) || !("userId" in value) || !("role" in value) || !("scope" in value)) {
    return undefined;
  }
  return value as McpPrincipal;
};

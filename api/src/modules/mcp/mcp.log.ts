import { logger } from "../../lib/logger";
import type { Role } from "../../generated/prisma/enums";

// Log mỗi lần gọi tool (BR-11): CHỈ siêu dữ liệu. Không ghi token, tham số (tiêu đề, mô tả việc…) hay
// dữ liệu trả về. `tokenId` là id dòng trong DB, không phải giá trị token.
export type McpCallLog = {
  tokenId: number;
  userId: number;
  role: Role;
  tool: string;
  // "ok" hoặc mã lỗi (FORBIDDEN, MCP_TOKEN_READONLY, THAM_SO_SAI, TASK_CHANGED…)
  outcome: string;
  ms: number;
};

export const logMcpCall = (entry: McpCallLog): void => {
  logger.info({ event: "mcp.call", ...entry }, "mcp.call");
};

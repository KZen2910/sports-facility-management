import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { MCP_LAST_USED_INTERVAL_MS, MCP_MESSAGES, MCP_TOKEN_PATTERN } from "./mcp.config";
import { type McpPrincipal, getPrincipal, setPrincipal } from "./mcp.types";

// Xác thực /api/mcp bằng token cá nhân (design mcp-server 3.6, ADR-0024). KHÔNG dùng cookie, KHÔNG gán
// req.user / req.auth: không có CSRF, token không đi vào đâu khác. Mọi cách thất bại (thiếu, sai dạng,
// không có, thu hồi, hết hạn, tài khoản ngừng) trả CÙNG MỘT 401 giống từng byte (AC-02.3).

const invalid = (res: Response): AppError => {
  res.set("WWW-Authenticate", 'Bearer error="invalid_token"');
  return new AppError(401, "MCP_TOKEN_INVALID", MCP_MESSAGES.tokenInvalid);
};

// Đúng MỘT header Authorization (Node bỏ các bản trùng khỏi req.headers nên đếm ở rawHeaders), dạng
// `<scheme> sfm_pat_<43 ký tự>`. Scheme không phân biệt hoa thường (RFC 7235); token và tiền tố phân
// biệt hoa thường. Sai dạng → null, KHÔNG truy vấn DB.
const SCHEME_AND_TOKEN = /^([A-Za-z]+) (sfm_pat_[A-Za-z0-9_-]{43})$/;

export const bearerTokenOf = (req: Pick<Request, "headers" | "rawHeaders">): string | null => {
  let count = 0;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i]?.toLowerCase() === "authorization") count++;
  }
  if (count !== 1) return null;
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const match = SCHEME_AND_TOKEN.exec(header);
  if (!match || match[1]?.toLowerCase() !== "bearer") return null;
  const token = match[2];
  return token !== undefined && MCP_TOKEN_PATTERN.test(token) ? token : null;
};

// So sánh hằng thời gian hash lưu với hash vừa tính (lớp phòng thủ thêm: tra theo hash vốn đã không lộ
// gì về token gốc). Khác độ dài / không phải hex → false, không ném lỗi (timingSafeEqual ném khi khác
// độ dài).
export const hashesMatch = (storedHex: string, computed: Buffer): boolean => {
  if (!/^[0-9a-f]+$/i.test(storedHex) || storedHex.length !== computed.length * 2) return false;
  return timingSafeEqual(Buffer.from(storedHex, "hex"), computed);
};

export const mcpAuth: RequestHandler = async (req, res, next) => {
  const token = bearerTokenOf(req);
  if (token === null) throw invalid(res);

  const hash = createHash("sha256").update(token).digest();
  const row = await prisma.mcpToken.findUnique({
    where: { tokenHash: hash.toString("hex") },
    select: {
      id: true,
      scope: true,
      expiresAt: true,
      revokedAt: true,
      tokenHash: true,
      user: { select: { id: true, role: true, isActive: true } },
    },
  });
  const now = new Date();
  if (
    !row ||
    !hashesMatch(row.tokenHash, hash) ||
    row.revokedAt !== null ||
    now.getTime() >= row.expiresAt.getTime() ||
    !row.user.isActive
  ) {
    throw invalid(res);
  }
  setPrincipal(res, {
    tokenId: row.id,
    userId: row.user.id,
    role: row.user.role,
    scope: row.scope,
  });
  next();
};

// Cập nhật "lần dùng gần nhất" (AC-02.6): tối đa 1 câu ghi / phút / token. Gọi SAU khi qua mọi bộ đếm
// (request bị 401 / 429 không cập nhật). Lỗi ghi chỉ log tên lớp lỗi, không làm hỏng response (TQ-7).
export const touchLastUsed = async (
  principal: McpPrincipal,
  now: Date = new Date(),
): Promise<void> => {
  try {
    await prisma.mcpToken.updateMany({
      where: {
        id: principal.tokenId,
        OR: [
          { lastUsedAt: null },
          { lastUsedAt: { lt: new Date(now.getTime() - MCP_LAST_USED_INTERVAL_MS) } },
        ],
      },
      data: { lastUsedAt: now },
    });
  } catch (err) {
    logger.warn({ errorName: err instanceof Error ? err.name : typeof err }, "mcp.lastUsed.failed");
  }
};

export { getPrincipal };

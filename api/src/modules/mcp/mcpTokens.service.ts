import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client";
import { AppError, sessionExpired, unprocessable } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import {
  DAY_MS,
  MCP_EXPIRED_VISIBLE_DAYS,
  MCP_MAX_ACTIVE_TOKENS,
  MCP_MESSAGES,
  MCP_TOKEN_PREFIX,
} from "./mcp.config";
import type { CreateMcpTokenBody } from "./mcpTokens.schema";

// Token cá nhân MCP (design mcp-server 3.2–3.4, ADR-0024). CHỈ lưu SHA-256 của token; token đầy đủ trả
// MỘT LẦN ở response tạo và không bao giờ được log. userId luôn lấy từ phiên (tham số của hàm).

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

// "sfm_pat_" + base64url(32 byte ngẫu nhiên) = 8 + 43 = 51 ký tự
export const generateToken = (): string =>
  `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;

export const tokenLimitReached = () => unprocessable("MCP_TOKEN_LIMIT", MCP_MESSAGES.tokenLimit);
export const tokenNotFound = () =>
  new AppError(404, "MCP_TOKEN_NOT_FOUND", MCP_MESSAGES.tokenNotFound);
export const mcpDisabled = () => new AppError(503, "MCP_DISABLED", MCP_MESSAGES.disabled);

const viewSelect = {
  id: true,
  name: true,
  scope: true,
  tokenPrefix: true,
  last4: true,
  createdAt: true,
  expiresAt: true,
  lastUsedAt: true,
} as const satisfies Prisma.McpTokenSelect;

type ViewRow = Prisma.McpTokenGetPayload<{ select: typeof viewSelect }>;

// KHÔNG có token_hash, không có token đầy đủ
export type McpTokenView = {
  id: number;
  name: string;
  scope: "READ" | "READ_WRITE";
  display: string; // "sfm_pat_…9QzK"
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  status: "ACTIVE" | "EXPIRED";
};

export const toTokenView = (row: ViewRow, now: Date): McpTokenView => ({
  id: row.id,
  name: row.name,
  scope: row.scope,
  display: `${row.tokenPrefix}…${row.last4}`,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  lastUsedAt: row.lastUsedAt === null ? null : row.lastUsedAt.toISOString(),
  status: row.expiresAt.getTime() <= now.getTime() ? "EXPIRED" : "ACTIVE",
});

// GET: token chưa thu hồi và (còn hạn hoặc hết hạn chưa quá 30 ngày), mới nhất trước (BR-03)
export const listTokens = async (
  userId: number,
  now: Date = new Date(),
): Promise<McpTokenView[]> => {
  const rows = await prisma.mcpToken.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date(now.getTime() - MCP_EXPIRED_VISIBLE_DAYS * DAY_MS) },
    },
    select: viewSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map((r) => toTokenView(r, now));
};

// POST: khoá dòng users (hai request song song xếp hàng, không cùng vượt giới hạn 5) → đếm token còn
// hiệu lực → chèn. Khoá users cùng thứ tự với đổi mật khẩu (UPDATE users trước, thu hồi token sau) nên
// không deadlock, và không còn token "lọt" sau khi đổi mật khẩu.
// `session`: tokenVersion của phiên đang gọi và công tắc MCP_ENABLED. Câu khoá đọc luôn token_version và
// is_active: phiên đã bị vô hiệu (đổi mật khẩu ở nơi khác, tài khoản ngừng) giữa lúc requireAuth và lúc
// khoá thì không tạo được token (review bảo mật L1).
export type CreateTokenSession = { tokenVersion: number; enabled: boolean };

export const createToken = async (
  userId: number,
  body: CreateMcpTokenBody,
  session: CreateTokenSession,
  now: Date = new Date(),
): Promise<{ token: McpTokenView; secret: string }> => {
  // Không cho tạo token khi tính năng đang tắt (controller đã qua validate: body sai vẫn báo 400 trước)
  if (!session.enabled) throw mcpDisabled();
  const secret = generateToken();
  const row = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<
          { id: number; token_version: number; is_active: number | boolean }[]
        >`SELECT id, token_version, is_active FROM users WHERE id = ${userId} FOR UPDATE`;
        const user = locked[0];
        if (!user || Number(user.token_version) !== session.tokenVersion || !user.is_active) {
          throw sessionExpired();
        }
        const active = await tx.mcpToken.count({
          where: { userId, revokedAt: null, expiresAt: { gt: now } },
        });
        if (active >= MCP_MAX_ACTIVE_TOKENS) throw tokenLimitReached();
        return tx.mcpToken.create({
          data: {
            userId,
            name: body.name,
            scope: body.scope,
            tokenHash: hashToken(secret),
            tokenPrefix: MCP_TOKEN_PREFIX,
            last4: secret.slice(-4),
            expiresAt: new Date(now.getTime() + body.expiresInDays * DAY_MS),
          },
          select: viewSelect,
        });
      }, LOCKING_TX_OPTIONS),
    { label: "mcp.createToken" },
  );
  return { token: toTokenView(row, now), secret };
};

// DELETE: MỘT câu UPDATE có điều kiện. Token của người khác / không tồn tại / đã thu hồi → cùng 404
// (không lộ id có tồn tại hay không). Token đã hết hạn vẫn thu hồi được.
export const revokeToken = async (
  userId: number,
  tokenId: number,
  now: Date = new Date(),
): Promise<void> => {
  const { count } = await prisma.mcpToken.updateMany({
    where: { id: tokenId, userId, revokedAt: null },
    data: { revokedAt: now },
  });
  if (count === 0) throw tokenNotFound();
};

// Thu hồi MỌI token còn dùng của một người, TRONG transaction của nơi gọi (đổi mật khẩu, Quản lý đặt
// lại mật khẩu: design BR-04). Phải gọi SAU câu UPDATE users (đã giữ khoá dòng) để xếp hàng đúng sau
// createToken.
export const revokeAllTokens = async (
  tx: Pick<Prisma.TransactionClient, "mcpToken">,
  userId: number,
  now: Date = new Date(),
): Promise<number> => {
  const { count } = await tx.mcpToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
  return count;
};

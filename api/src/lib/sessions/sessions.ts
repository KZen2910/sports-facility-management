import { randomBytes } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import type { Role, SessionRevokeReason } from "../../generated/prisma/enums";
import { SESSION_DAYS } from "../authCookie";
import { AppError } from "../errors";
import { logger } from "../logger";
import { hub } from "../realtime/hub";
import { LOCKING_TX_OPTIONS, prisma } from "../prisma";
import { isTrue, rawUtcDate } from "../rawSql";
import { SESSION_ID_PATTERN } from "./sessionId";

// Phiên đăng nhập (account-tabs design 9.4, ADR-0030). JWT mang `sid` = sessions.id; `public_id` là mã
// khác, chỉ dùng ở API danh sách / thu hồi. `token_version` giữ nguyên làm "thế hệ của cả tài khoản"
// (ADR-0008). Thời gian ghi bằng UTC_TIMESTAMP(3) (DB lưu UTC, CLAUDE.md).
//
// THỨ TỰ KHOÁ: `sessions` luôn khoá SAU CÙNG (users → mcp_tokens → sessions; courts → users → ...).
// Thu hồi, job dọn, last_seen chỉ chạm sessions; không đường nào khoá users khi đang giữ sessions.

export const MAX_ACTIVE_SESSIONS = 10;
// Tài khoản demo dùng chung nên không bị trần 10 (người thứ 11 sẽ đá người đang thử ra), nhưng vẫn có
// trần riêng để số dòng `sessions` không tăng vô hạn (ADR-0030, L-4)
export const DEMO_MAX_ACTIVE_SESSIONS = 200;
export const LAST_SEEN_INTERVAL_MINUTES = 5;
export const ACTIVE_NOW_MS = LAST_SEEN_INTERVAL_MINUTES * 60_000;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

// 16 byte ngẫu nhiên → 22 ký tự base64url (128 bit)
export const newSessionCode = (): string => randomBytes(16).toString("base64url");

export const sessionNotFound = () =>
  new AppError(404, "SESSION_NOT_FOUND", "Phiên không tồn tại hoặc đã đăng xuất");

// prisma hoặc tx (người gọi chọn transaction để thu hồi cùng lúc với việc tăng token_version)
type Client = Prisma.TransactionClient;

export type SessionMeta = { browser: string | null; os: string | null; ipPrefix: string | null };

export type CreatedSession = { sid: string; publicId: string; expiresAt: Date };

// ----- Tạo phiên (đăng nhập / đăng ký) -----
// BEGIN; khoá users (xếp hàng các lần đăng nhập cùng tài khoản → trần 10 đúng khi song song); INSERT;
// thu hồi phiên cũ CÙNG tài khoản của cookie đang gửi kèm (`replaceSid`); áp trần `maxActive` theo
// last_seen_at (phiên mới luôn nằm trong trần); COMMIT; rồi thu hồi `replaceSid` của tài khoản KHÁC bằng
// một câu tự commit NGOÀI transaction (hai trình duyệt đăng nhập chéo cookie không thể khoá vòng, L-2);
// đóng SSE của các phiên bị thu hồi.
export const createSession = async (
  userId: number,
  meta: SessionMeta,
  { maxActive, replaceSid }: { maxActive: number; replaceSid?: string | undefined },
): Promise<CreatedSession> => {
  const sid = newSessionCode();
  const publicId = newSessionCode();
  const expiresAt = new Date(Date.now() + SESSION_MS);
  const closed: string[] = [];
  const replaceValid = replaceSid !== undefined && SESSION_ID_PATTERN.test(replaceSid);

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    await tx.session.create({
      data: {
        id: sid,
        publicId,
        userId,
        browser: meta.browser,
        os: meta.os,
        ipPrefix: meta.ipPrefix,
        expiresAt,
      },
      select: { id: true },
    });
    if (replaceValid) {
      const replaced = await tx.$executeRaw`
        UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'LOGOUT'
        WHERE id = ${replaceSid} AND user_id = ${userId} AND revoked_at IS NULL`;
      if (replaced > 0) closed.push(replaceSid);
    }
    const extra = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM sessions
      WHERE user_id = ${userId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)
      ORDER BY last_seen_at DESC, created_at DESC
      LIMIT 1000 OFFSET ${maxActive}`;
    if (extra.length > 0) {
      const ids = extra.map((r) => r.id);
      await tx.$executeRaw`
        UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'LIMIT'
        WHERE id IN (${Prisma.join(ids)}) AND revoked_at IS NULL`;
      closed.push(...ids);
    }
  }, LOCKING_TX_OPTIONS);

  // Phiên của tài khoản khác (đã qua kiểm `tv`): một câu tự commit, không giữ khoá users / sessions nào
  if (replaceValid && !closed.includes(replaceSid)) {
    // Phiên mới đã commit: câu này lỗi thì chỉ ghi log (không log sid), không làm hỏng đăng nhập (T-2)
    try {
      const other = await prisma.$executeRaw`
        UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'LOGOUT'
        WHERE id = ${replaceSid} AND revoked_at IS NULL`;
      if (other > 0) closed.push(replaceSid);
    } catch (error) {
      logger.warn(
        {
          event: "sessions.replaceSid",
          causeName: error instanceof Error ? error.name : typeof error,
        },
        "Không thu hồi được phiên cũ của tài khoản khác",
      );
    }
  }

  hub.closeSessions(closed);
  return { sid, publicId, expiresAt };
};

// ----- Thu hồi -----

// Mọi câu tăng token_version phải gọi hàm này trong CÙNG client / transaction (ADR-0030); sau commit
// gọi hub.closeUserSessions. `token_version` vẫn là chốt an toàn chính; đây để danh sách đúng và đóng SSE.
export const revokeUserSessions = async (
  client: Client,
  userId: number,
  { except, reason }: { except?: string | undefined; reason: SessionRevokeReason },
): Promise<number> => {
  const keep = except === undefined ? Prisma.empty : Prisma.sql`AND id <> ${except}`;
  return client.$executeRaw`
    UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = ${reason}
    WHERE user_id = ${userId} AND revoked_at IS NULL ${keep}`;
};

// Thu hồi một phiên theo `public_id`. Câu tra LUÔN kèm user_id: phiên của người khác và phiên không
// tồn tại cho cùng kết quả 404 (AC-07.6). Đã thu hồi / hết hạn → vẫn thành công (idempotent).
export const revokeSessionByPublicId = async (
  userId: number,
  publicId: string,
  currentSid: string,
): Promise<{ current: boolean }> => {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM sessions WHERE public_id = ${publicId} AND user_id = ${userId}`;
  const target = rows[0];
  if (!target) throw sessionNotFound();
  await prisma.$executeRaw`
    UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'USER_REVOKED'
    WHERE id = ${target.id} AND revoked_at IS NULL`;
  hub.closeSession(target.id);
  return { current: target.id === currentSid };
};

// "Đăng xuất mọi thiết bị khác": không tăng token_version, không chạm token MCP [Q20b]
export const revokeOtherSessions = async (userId: number, currentSid: string): Promise<number> => {
  const revoked = await prisma.$executeRaw`
    UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'OTHERS_REVOKED'
    WHERE user_id = ${userId} AND id <> ${currentSid} AND revoked_at IS NULL`;
  hub.closeUserSessions(userId, { except: currentSid });
  return revoked;
};

// Cookie còn "đúng thế hệ": phiên tồn tại, thuộc `userId` và `tv` khớp users.token_version. Cookie cũ sau
// khi đổi mật khẩu vẫn có chữ ký hợp lệ và cùng `sid` nên chỉ kiểm chữ ký là chưa đủ (M-1). Tách khỏi câu
// UPDATE (không JOIN users) để câu ghi chỉ khoá sessions, đúng thứ tự khoá của file này.
export const cookieMatchesSession = async (claims: {
  id: number;
  sid: string;
  tv: number;
}): Promise<boolean> => {
  const auth = await findSessionAuth(claims.sid);
  return auth !== null && auth.userId === claims.id && auth.tokenVersion === claims.tv;
};

// Đăng xuất: chỉ thu hồi khi cookie khớp phiên (`cookieMatchesSession`); không đóng SSE ở đây (controller
// đóng, để DB lỗi vẫn đóng luồng). Trả true khi có dòng bị thu hồi.
export const revokeOwnSession = async (claims: {
  id: number;
  sid: string;
  tv: number;
}): Promise<boolean> => {
  if (!(await cookieMatchesSession(claims))) return false;
  const n = await prisma.$executeRaw`
    UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoke_reason = 'LOGOUT'
    WHERE id = ${claims.sid} AND user_id = ${claims.id} AND revoked_at IS NULL`;
  return n > 0;
};

// ----- requireAuth: một câu sessions JOIN users theo khoá chính -----
export type SessionAuth = {
  userId: number;
  role: Role;
  tokenVersion: number;
  isActive: boolean;
  expiresAt: Date;
  revoked: boolean;
  lastSeenAt: Date;
};

type SessionAuthRow = {
  userId: number;
  expiresAt: Date | string;
  revokedAt: Date | string | null;
  lastSeenAt: Date | string;
  role: Role;
  isActive: unknown;
  tokenVersion: number | bigint;
};

export const findSessionAuth = async (sid: string): Promise<SessionAuth | null> => {
  const rows = await prisma.$queryRaw<SessionAuthRow[]>`
    SELECT s.user_id AS userId, s.expires_at AS expiresAt, s.revoked_at AS revokedAt,
      s.last_seen_at AS lastSeenAt, u.role AS role, u.is_active AS isActive,
      u.token_version AS tokenVersion
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ${sid}`;
  const row = rows[0];
  if (!row) return null;
  return {
    userId: Number(row.userId),
    role: row.role,
    tokenVersion: Number(row.tokenVersion),
    isActive: isTrue(row.isActive),
    expiresAt: rawUtcDate(row.expiresAt) ?? new Date(0),
    revoked: row.revokedAt !== null,
    lastSeenAt: rawUtcDate(row.lastSeenAt) ?? new Date(0),
  };
};

// last_seen_at: tối đa 1 lần / 5 phút / phiên, câu UPDATE có điều kiện (nhiều request song song chỉ
// ghi 1 lần). KHÔNG await ở requireAuth; lỗi chỉ log (TQ-8).
export const touchSession = (sid: string): Promise<number> =>
  prisma.$executeRaw`
    UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(3)
    WHERE id = ${sid}
      AND last_seen_at < UTC_TIMESTAMP(3) - INTERVAL ${LAST_SEEN_INTERVAL_MINUTES} MINUTE`;

export const needsTouch = (lastSeenAt: Date, now: Date = new Date()): boolean =>
  now.getTime() - lastSeenAt.getTime() > ACTIVE_NOW_MS;

// ----- Danh sách (GET /api/me/sessions) -----
export type SessionItem = {
  id: string;
  current: boolean;
  browser: string | null;
  os: string | null;
  ipPrefix: string | null;
  createdAt: string;
  lastSeenAt: string;
  activeNow: boolean;
};

export const listSessions = async (
  userId: number,
  currentSid: string,
  restricted: boolean,
  now: Date = new Date(),
): Promise<{ restricted: boolean; items: SessionItem[] }> => {
  const rows = await prisma.session.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
      // Tài khoản demo: lọc ở MÁY CHỦ, chỉ phiên hiện tại [Q18]
      ...(restricted ? { id: currentSid } : {}),
    },
    orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
    take: 50,
  });
  const items = rows.map((r): SessionItem => ({
    id: r.publicId,
    current: r.id === currentSid,
    browser: r.browser,
    os: r.os,
    ipPrefix: r.ipPrefix,
    createdAt: r.createdAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    activeNow: now.getTime() - r.lastSeenAt.getTime() <= ACTIVE_NOW_MS,
  }));
  // Phiên hiện tại đứng đầu; còn lại giữ thứ tự lastSeenAt DESC
  return {
    restricted,
    items: [...items.filter((i) => i.current), ...items.filter((i) => !i.current)],
  };
};

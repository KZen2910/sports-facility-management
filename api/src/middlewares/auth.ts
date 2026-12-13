import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "../generated/prisma/enums";
import { env } from "../config/env";
import { forbidden, sessionExpired, unauthorized } from "../lib/errors";
import { logger } from "../lib/logger";
import { findSessionAuth, needsTouch, touchSession } from "../lib/sessions/sessions";
import { SESSION_ID_PATTERN } from "../lib/sessions/sessionId";
import { ACCESS_TOKEN_COOKIE } from "../lib/authCookie";

type TokenClaims = { id: number; tv: number; sid: string };

// Lấy id người dùng, `tv` (token_version, ADR-0008) và `sid` (sessions.id, ADR-0030) từ token. Trả về
// null nếu token hết hạn, sai chữ ký, sai thuật toán, `sub` không phải số nguyên dương, `tv` sai kiểu
// hoặc THIẾU, `sid` thiếu / sai dạng (22 ký tự base64url). Token cấp trước account-tabs (không có `sid`)
// → null → 401 SESSION_EXPIRED: mọi người đăng nhập lại một lần [Q20a]. Nhánh "thiếu `tv` = 0" đã gỡ
// (qua hạn gỡ của ADR-0008).
export const claimsFromToken = (token: string): TokenClaims | null => {
  let payload: string | jwt.JwtPayload;
  try {
    // Chỉ nhận HS256: chặn token "alg: none" và token ký bằng thuật toán khác.
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
  if (typeof payload === "string" || typeof payload.sub !== "string") return null;
  if (!/^[1-9]\d*$/.test(payload.sub)) return null;
  const id = Number(payload.sub);
  if (!Number.isSafeInteger(id)) return null;

  const rawTv: unknown = payload["tv"];
  if (typeof rawTv !== "number" || !Number.isSafeInteger(rawTv) || rawTv < 0) return null;
  const rawSid: unknown = payload["sid"];
  if (typeof rawSid !== "string" || !SESSION_ID_PATTERN.test(rawSid)) return null;
  return { id, tv: rawTv, sid: rawSid };
};

// Đọc JWT từ cookie httpOnly, rồi MỘT câu `sessions JOIN users` theo khoá chính (ADR-0030): phiên còn
// hiệu lực (chưa thu hồi, chưa hết hạn), đúng chủ (`user_id = sub`), tài khoản còn hoạt động và `tv`
// khớp token_version. Vai trò lấy từ DB (không tin `role` trong token): đổi vai trò có hiệu lực ngay,
// tài khoản bị xoá mất phiên ngay (BR-18), đổi mật khẩu làm mọi phiên khác mất hiệu lực (ADR-0008).
// Mọi lý do cùng một mã 401 SESSION_EXPIRED (errorHandler xoá cookie) nên không lộ lý do.
// last_seen_at được ghi tối đa 1 lần / 5 phút / phiên, KHÔNG await (không cộng độ trễ).
export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") throw unauthorized();

  const claims = claimsFromToken(token);
  // SESSION_EXPIRED: errorHandler xoá cookie phiên.
  if (claims === null) throw sessionExpired();

  const session = await findSessionAuth(claims.sid);
  if (
    !session ||
    session.userId !== claims.id ||
    session.revoked ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.isActive ||
    session.tokenVersion !== claims.tv
  ) {
    throw sessionExpired();
  }

  if (needsTouch(session.lastSeenAt)) {
    touchSession(claims.sid).catch((err: unknown) => {
      logger.warn(
        { event: "sessions.touch", causeName: err instanceof Error ? err.name : "unknown" },
        "sessions.touch lỗi",
      );
    });
  }

  req.user = {
    id: session.userId,
    role: session.role,
    tokenVersion: session.tokenVersion,
    sessionId: claims.sid,
  };
  next();
};

// Dùng sau requireAuth: chỉ cho các vai trò được liệt kê đi tiếp.
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

// Đăng nhập TUỲ CHỌN (ai-assistant 2.1): không có cookie phiên → khách vãng lai (req.user không có);
// cookie hợp lệ → giống requireAuth; cookie CÓ nhưng sai / hết hạn / tài khoản không còn → 401
// SESSION_EXPIRED (errorHandler xoá cookie), KHÔNG lặng lẽ hạ xuống vãng lai để web cập nhật lại
// trạng thái đăng nhập.
export const optionalAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") return next();
  return requireAuth(req, res, next);
};

import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "../generated/prisma/enums";
import { env } from "../config/env";
import { forbidden, sessionExpired, unauthorized } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { ACCESS_TOKEN_COOKIE } from "../lib/authCookie";

type TokenClaims = { id: number; tv: number };

// Lấy id người dùng và `tv` (token_version, ADR-0008) từ token. Trả về null nếu token hết hạn, sai
// chữ ký, sai thuật toán, `sub` không phải số nguyên dương hoặc `tv` sai kiểu.
// `tv` THIẾU → 0 (token cấp trước khi có cột token_version, design my-account 2.6 [TL-7]);
// `tv` có nhưng không phải số nguyên ≥ 0 ("1", -1, 1.5, null, true, []) → null (401).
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
  if (rawTv === undefined) return { id, tv: 0 };
  if (typeof rawTv !== "number" || !Number.isSafeInteger(rawTv) || rawTv < 0) return null;
  return { id, tv: rawTv };
};

// Đọc JWT từ cookie httpOnly, kiểm tra tài khoản còn trong DB và `tv` khớp token_version, rồi gán
// req.user. Vai trò lấy từ DB (không tin `role` trong token): đổi vai trò có hiệu lực ngay, tài
// khoản bị xoá mất phiên ngay (BR-18), đổi mật khẩu làm mọi phiên khác mất hiệu lực (ADR-0008).
// Tài khoản ngừng hoạt động (is_active = false, ADR-0012) → 401 dù `tv` khớp: ngừng luôn tăng `tv`,
// kiểm thêm cột là phòng thủ chiều sâu cho đường ghi quên tăng `tv` (sửa tay DB, seed) – TL-5.
// Vẫn đúng MỘT câu SQL mỗi request (thêm cột).
export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") throw unauthorized();

  const claims = claimsFromToken(token);
  // SESSION_EXPIRED: errorHandler xoá cookie phiên.
  if (claims === null) throw sessionExpired();

  const user = await prisma.user.findUnique({
    where: { id: claims.id },
    select: { id: true, role: true, tokenVersion: true, isActive: true },
  });
  if (!user || !user.isActive) throw sessionExpired();
  // Mật khẩu đã đổi sau khi token được cấp (hoặc token giả `tv`) → phiên hết hiệu lực
  if (user.tokenVersion !== claims.tv) throw sessionExpired();

  req.user = { id: user.id, role: user.role, tokenVersion: user.tokenVersion };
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

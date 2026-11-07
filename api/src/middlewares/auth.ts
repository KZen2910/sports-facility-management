import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "../generated/prisma/enums";
import { env } from "../config/env";
import { forbidden, sessionExpired, unauthorized } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { ACCESS_TOKEN_COOKIE, clearAuthCookie } from "../modules/auth/auth.token";

export { ACCESS_TOKEN_COOKIE };

// Lấy id người dùng từ token. Trả về null nếu token hết hạn, sai chữ ký, sai thuật toán
// hoặc `sub` không phải số nguyên dương.
const userIdFromToken = (token: string): number | null => {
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
  return Number.isSafeInteger(id) ? id : null;
};

// Đọc JWT từ cookie httpOnly, kiểm tra tài khoản còn trong DB, rồi gán req.user.
// Vai trò lấy từ DB (không tin `role` trong token): đổi vai trò có hiệu lực ngay,
// tài khoản bị xoá mất phiên ngay (BR-18).
export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") throw unauthorized();

  const id = userIdFromToken(token);
  if (id === null) {
    clearAuthCookie(res);
    throw sessionExpired();
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) {
    clearAuthCookie(res);
    throw sessionExpired();
  }

  req.user = { id: user.id, role: user.role };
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

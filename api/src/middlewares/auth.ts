import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Role } from "../generated/prisma/enums";
import { env } from "../config/env";
import { forbidden, unauthorized } from "../lib/errors";

export const ACCESS_TOKEN_COOKIE = "access_token";

type TokenPayload = { sub: string; role: Role };

// Đọc JWT từ cookie httpOnly và gán req.user.
// Module auth (tuần 1) sẽ tạo token này khi đăng nhập.
export const requireAuth = (req: Request, _res: Response, next: NextFunction) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string") return next(unauthorized());

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as TokenPayload;
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || !Object.values(Role).includes(payload.role)) {
      return next(unauthorized("Phiên đăng nhập không hợp lệ"));
    }
    req.user = { id, role: payload.role };
    next();
  } catch {
    next(unauthorized("Phiên đăng nhập đã hết hạn hoặc không hợp lệ"));
  }
};

// Dùng sau requireAuth: chỉ cho các vai trò được liệt kê đi tiếp.
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

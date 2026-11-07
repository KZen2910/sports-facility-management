import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "../../generated/prisma/enums";
import { env } from "../../config/env";

// Tên cookie phiên; requireAuth (middlewares/auth.ts) đọc cookie này.
export const ACCESS_TOKEN_COOKIE = "access_token";

// Phiên đăng nhập 7 ngày, không tự gia hạn (BR-07). JWT và cookie hết hạn cùng lúc.
export const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

// Thuộc tính chung của cookie phiên. clearCookie phải dùng cùng path / sameSite / secure
// thì trình duyệt mới xoá đúng cookie.
const baseCookieOptions: CookieOptions = {
  httpOnly: true, // JavaScript trên trình duyệt không đọc được (chống đánh cắp qua XSS)
  sameSite: "lax", // không gửi kèm POST từ site khác (giảm CSRF)
  secure: env.NODE_ENV === "production", // dev chạy http://localhost
  path: "/",
};

export const accessCookieOptions: CookieOptions = { ...baseCookieOptions, maxAge: SESSION_MS };

// Payload chỉ có `sub` (id) và `role`. Server KHÔNG tin `role` này (requireAuth đọc vai trò từ DB);
// giữ lại để frontend có thể đọc nếu cần.
export const signAccessToken = (user: { id: number; role: Role }): string =>
  jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: String(user.id),
    expiresIn: `${SESSION_DAYS}d`,
    algorithm: "HS256",
  });

export const setAuthCookie = (res: Response, token: string) => {
  res.cookie(ACCESS_TOKEN_COOKIE, token, accessCookieOptions);
};

export const clearAuthCookie = (res: Response) => {
  res.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions);
};

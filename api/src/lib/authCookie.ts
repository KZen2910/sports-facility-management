import type { CookieOptions, Response } from "express";
import { env } from "../config/env";

// Cookie phiên đăng nhập (BR-07). Dùng chung cho module auth (đặt cookie) và
// middleware requireAuth (đọc / xoá cookie), nên đặt ở lib thay vì trong module.

export const ACCESS_TOKEN_COOKIE = "access_token";

// Phiên 7 ngày, không tự gia hạn. JWT (auth.token.ts) và cookie hết hạn cùng lúc.
export const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

// Thuộc tính chung của cookie phiên. clearCookie phải dùng cùng path / sameSite / secure
// thì trình duyệt mới xoá đúng cookie.
const baseCookieOptions: CookieOptions = {
  httpOnly: true, // JavaScript trên trình duyệt không đọc được (chống đánh cắp qua XSS)
  sameSite: "lax", // không gửi kèm POST từ site khác (giảm CSRF)
  secure: env.NODE_ENV === "production", // chỉ gửi qua HTTPS khi chạy production
  path: "/",
};

export const accessCookieOptions: CookieOptions = { ...baseCookieOptions, maxAge: SESSION_MS };

export const setAuthCookie = (res: Response, token: string) => {
  res.cookie(ACCESS_TOKEN_COOKIE, token, accessCookieOptions);
};

export const clearAuthCookie = (res: Response) => {
  res.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions);
};

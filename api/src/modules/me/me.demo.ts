import type { RequestHandler } from "express";
import { demoAccountReadonly, sessionExpired, unauthorized } from "../../lib/errors";
import { prisma } from "../../lib/prisma";

// Tài khoản demo chỉ đọc (design my-account 2.9, review bảo mật M1). Trên bản demo công khai mọi
// người dùng chung vài tài khoản thử; một người đổi mật khẩu là khoá những người còn lại.
// DEMO_READONLY_EMAILS (envSchema) liệt kê các email đó; người dùng có email trong danh sách nhận
// 403 DEMO_ACCOUNT_READONLY ở PATCH /api/me và POST /api/me/password.
//
// Đặt SAU requireAuth, TRƯỚC passwordLimiter và validate: không chạy bcrypt, không bị đếm vào giới
// hạn đổi mật khẩu, không lộ quy tắc dữ liệu. Danh sách rỗng (không đặt biến) → bỏ qua, không thêm
// câu SQL nào: hành vi như trước khi có M1.

// demoAccountReadonly nằm ở lib/errors (admin-bookings TB-1 dùng chung); export lại cho nơi gọi cũ.
export { demoAccountReadonly };

// `emails` đã chuẩn hoá chữ thường (envSchema); email trong DB cũng lưu chữ thường (auth BR-02)
export const createDemoReadonlyGuard = (emails: readonly string[]): RequestHandler => {
  const blocked = new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (blocked.size === 0) return (_req, _res, next) => next();

  return async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { email: true },
    });
    if (!user) throw sessionExpired();
    if (blocked.has(user.email.toLowerCase())) throw demoAccountReadonly();
    next();
  };
};

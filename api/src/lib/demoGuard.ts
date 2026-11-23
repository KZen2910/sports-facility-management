import type { RequestHandler } from "express";
import { demoAccountReadonly, sessionExpired, unauthorized } from "./errors";
import { prisma } from "./prisma";

// Chặn thao tác ghi của tài khoản demo chỉ đọc (DEMO_READONLY_EMAILS). Trên bản demo công khai mọi
// người dùng chung vài tài khoản thử; một người đổi mật khẩu / khoá tài khoản là hỏng demo của những
// người còn lại. Dùng ở:
//   - my-account M1 (PATCH /api/me, POST /api/me/password): câu mặc định của demoAccountReadonly;
//   - people Q9 (mọi route ghi /api/admin/staff, /api/admin/customers): chặn với MỌI tài khoản đích,
//     kể cả tài khoản seed, câu "Tài khoản demo không được thực hiện thao tác này".
//
// Đặt SAU requireAuth (+ requireRole), TRƯỚC limiter và validate: 403 không tốn lượt, không chạy
// bcrypt, không lộ quy tắc dữ liệu / email đã có / id tồn tại. Danh sách rỗng (không đặt biến) → bỏ
// qua, KHÔNG thêm câu SQL nào.
// `emails` đã chuẩn hoá chữ thường (envSchema); email trong DB cũng lưu chữ thường (auth BR-02).
export const createDemoReadonlyGuard = (
  emails: readonly string[],
  message?: string,
): RequestHandler => {
  const blocked = new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (blocked.size === 0) return (_req, _res, next) => next();

  return async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { email: true },
    });
    if (!user) throw sessionExpired();
    if (blocked.has(user.email.toLowerCase())) throw demoAccountReadonly(message);
    next();
  };
};

import type { RequestHandler } from "express";
import { emailSet, isDemoAccount } from "./demoViewer";
import { demoAccountReadonly, sessionExpired, unauthorized } from "./errors";
import { prisma } from "./prisma";
import { SEED_ACCOUNT_EMAILS } from "./seedAccounts";

// Chặn thao tác ghi của tài khoản demo (isDemoAccount: email trong DEMO_READONLY_EMAILS, hoặc tài
// khoản seed STAFF / ADMIN khi chế độ demo bật – people H-1). Trên bản demo công khai mọi người dùng
// chung vài tài khoản thử; một người đổi mật khẩu / khoá tài khoản là hỏng demo của những người còn
// lại. Dùng ở:
//   - my-account M1 (PATCH /api/me, POST /api/me/password): câu mặc định của demoAccountReadonly;
//   - people Q9 (mọi route ghi /api/admin/staff, /api/admin/customers): chặn với MỌI tài khoản đích,
//     kể cả tài khoản seed, câu "Tài khoản demo không được thực hiện thao tác này".
//
// Đặt SAU requireAuth (+ requireRole), TRƯỚC limiter và validate: 403 không tốn lượt, không chạy
// bcrypt, không lộ quy tắc dữ liệu / email đã có / id tồn tại. Danh sách rỗng (không đặt biến) → bỏ
// qua, KHÔNG thêm câu SQL nào.
export const createDemoReadonlyGuard = (
  emails: readonly string[],
  message?: string,
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
): RequestHandler => {
  const isDemo = createDemoCheck(emails, seedEmails);

  return async (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (await isDemo(req.user.id)) throw demoAccountReadonly(message);
    next();
  };
};

// Hàm kiểm dùng chung "người gọi có phải tài khoản demo không" (cùng điều kiện isDemoAccount với guard
// ở trên). Danh sách rỗng → luôn false, KHÔNG chạy câu SQL nào. Dùng cho guard và cho cờ `readOnly`
// của xem trước excel-import. Không có người dùng trong DB → sessionExpired (như guard).
export const createDemoCheck = (
  emails: readonly string[],
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
): ((userId: number) => Promise<boolean>) => {
  const demo = emailSet(emails);
  if (demo.size === 0) return async () => false;
  const seed = emailSet(seedEmails);

  return async (userId) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, role: true },
    });
    if (!user) throw sessionExpired();
    return isDemoAccount(user, demo, seed);
  };
};

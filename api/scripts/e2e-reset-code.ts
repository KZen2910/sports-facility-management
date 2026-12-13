// Helper E2E (forgot-password-otp TQ-6): chèn MỘT mã đặt lại mật khẩu đã biết vào database *_e2e, vì API
// E2E (production) tắt SMTP nên spec không đọc được mã từ email. KHÔNG có endpoint test nào trong API.
//
// Dùng:  cd api && npx tsx scripts/e2e-reset-code.ts <email> <mã 6 số> [expiresInSeconds=600]
// Cần DATABASE_URL (tên kết thúc "_e2e", như e2e-prepare.ts) và PASSWORD_RESET_SECRET GIỐNG của API đang
// chạy (nếu không đặt thì dùng E2E_PASSWORD_RESET_SECRET do web/e2e/env.ts sinh). Không in mã, secret, email.
import { parseResetCodeArgs } from "../src/config/e2eResetCodeArgs";

const main = async (): Promise<void> => {
  const { email, code, expiresInSeconds } = parseResetCodeArgs(
    process.argv.slice(2),
    process.env["DATABASE_URL"],
  );
  // src/config/env (nạp qua hashCode) đòi vài biến; script chỉ cần PASSWORD_RESET_SECRET
  process.env["PASSWORD_RESET_SECRET"] ||= process.env["E2E_PASSWORD_RESET_SECRET"];
  if (!process.env["PASSWORD_RESET_SECRET"]) throw new Error("Thiếu PASSWORD_RESET_SECRET");
  process.env["NODE_ENV"] ||= "test";
  process.env["JWT_SECRET"] ||=
    process.env["E2E_JWT_SECRET"] ?? "e2e-reset-code-helper-unused-0123456789abcdef";

  // Nạp SAU khi đã kiểm tên database (lib/prisma đọc DATABASE_URL khi import)
  const { prisma } = await import("../src/lib/prisma.js");
  const { hashCode } = await import("../src/modules/auth/passwordReset.code.js");
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error("Không có tài khoản với email này trong database E2E");
    // Cùng đồng hồ MySQL với service (UTC_TIMESTAMP)
    await prisma.$executeRaw`
      INSERT INTO password_reset_codes (user_id, code_hash, expires_at, failed_attempts, created_at)
      VALUES (${user.id}, ${hashCode(user.id, code)},
              UTC_TIMESTAMP(3) + INTERVAL ${expiresInSeconds} SECOND, 0, UTC_TIMESTAMP(3))`;
    console.log("[e2e] Đã chèn mã đặt lại mật khẩu");
  } finally {
    await prisma.$disconnect();
  }
};

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "Lỗi không rõ");
  process.exit(1);
});

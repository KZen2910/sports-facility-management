import { execFileSync } from "node:child_process";
import path from "node:path";
import { e2eDatabaseUrl, ensureSecrets } from "./env";

// forgot-password-otp TQ-6: E2E không đọc được mã từ email (API chạy production, SMTP tắt) và API không
// có endpoint "lộ mã". Thay vào đó chèn thẳng một dòng mã ĐÃ BIẾT vào DB *_e2e, băm HMAC bằng
// PASSWORD_RESET_SECRET của lần chạy E2E (ensureSecrets, cùng giá trị API đang dùng).
//
// Script `api/scripts/e2e-reset-code.ts` (npm run e2e:reset-code):
//   npx tsx scripts/e2e-reset-code.ts <email> <code> [expiresInSeconds]
//   - DATABASE_URL phải là *_e2e (như e2e-prepare.ts); PASSWORD_RESET_SECRET lấy từ biến môi trường;
//   - INSERT 1 dòng password_reset_codes: code_hash = hashCode(userId, code), expires_at = bây giờ +
//     expiresInSeconds (mặc định 600), failed_attempts = 0; không in mã ra stdout.
// API so mã nhập với TẤT CẢ mã còn hiệu lực của tài khoản (không chỉ dòng mới nhất), nên chèn trước hay
// sau khi việc nền của "Gửi mã" tạo mã ngẫu nhiên đều được.

// Playwright nạp e2e dạng CommonJS (có __dirname, không có import.meta) – giống import-support.ts.
const apiDir = path.resolve(__dirname, "..", "..", "api");

/** Chèn mã đã biết cho `email`. Chạy tuần tự (workers: 1), mỗi lần vài trăm ms. */
export function insertResetCode(email: string, code: string, expiresInSeconds = 600): void {
  const secrets = ensureSecrets();
  execFileSync("npx", ["tsx", "scripts/e2e-reset-code.ts", email, code, String(expiresInSeconds)], {
    cwd: apiDir,
    env: {
      ...process.env,
      DATABASE_URL: e2eDatabaseUrl(),
      PASSWORD_RESET_SECRET: secrets.PASSWORD_RESET_SECRET,
    },
    // npx là npx.cmd trên Windows
    shell: process.platform === "win32",
    stdio: ["ignore", "ignore", "inherit"],
  });
}

/** Mã không bao giờ trùng mã đã chèn. */
export const WRONG_CODE = "111111";
export const KNOWN_CODE = "483920";
export const NEW_PASSWORD = "MatKhauMoi@2026";
export const RESET_DONE_NOTICE = "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới";

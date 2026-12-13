import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { e2eDatabaseUrl, ensureSecrets } from "./env";

// forgot-password-otp TQ-6: E2E không đọc được mã từ email (API chạy production, SMTP tắt) và API không
// có endpoint "lộ mã". Thay vào đó chèn thẳng một dòng mã ĐÃ BIẾT vào DB *_e2e, băm HMAC bằng
// PASSWORD_RESET_SECRET của lần chạy E2E (ensureSecrets, cùng giá trị API đang dùng).
//
// PHỤ THUỘC BACKEND (chưa có trong api/ khi viết file này): script `api/scripts/e2e-reset-code.ts`
//   npx tsx scripts/e2e-reset-code.ts <email> <code> [expiresInSeconds]
//   - đọc DATABASE_URL (phải là *_e2e, như e2e-prepare.ts) và PASSWORD_RESET_SECRET từ biến môi trường;
//   - tìm user theo email; INSERT 1 dòng password_reset_codes: code_hash = hashCode(userId, code) (hàm
//     của passwordReset.code.ts), expires_at = UTC_TIMESTAMP(3) + expiresInSeconds (mặc định 600),
//     failed_attempts = 0; thoát mã 0, không in mã ra stdout.
// Dòng mới nhất (id lớn nhất) là dòng API dùng khi đặt lại, nên chèn SAU khi bấm "Gửi mã" cũng được.

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../api");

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

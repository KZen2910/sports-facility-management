import { existsSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

// Đọc cấu hình cho test. Ưu tiên:
//   1. api/.env.test (copy từ .env.test.example)
//   2. biến môi trường TEST_DATABASE_URL (ví dụ trên CI)
//   3. URL giả – đủ cho test không cần DB; test *.int.test.ts sẽ báo không kết nối được.
// Không bao giờ dùng DATABASE_URL của api/.env (database dev) cho test.
export const PLACEHOLDER_DATABASE_URL = "mysql://test:test@127.0.0.1:3306/sports_facility_test";
const TEST_JWT_SECRET = "test_only_jwt_secret_do_not_use_in_production_0123456789";

export const loadTestEnv = (): void => {
  const envFile = path.resolve(__dirname, "../.env.test");
  const fromFile = existsSync(envFile) ? dotenv.config({ path: envFile, quiet: true }).parsed : {};

  process.env["NODE_ENV"] = "test";
  process.env["DATABASE_URL"] =
    fromFile?.["DATABASE_URL"] ?? process.env["TEST_DATABASE_URL"] ?? PLACEHOLDER_DATABASE_URL;
  process.env["JWT_SECRET"] = fromFile?.["JWT_SECRET"] ?? TEST_JWT_SECRET;
  process.env["ALLOWED_ORIGINS"] = fromFile?.["ALLOWED_ORIGINS"] ?? "http://localhost:3000";
  process.env["TRUST_PROXY"] = "0";
  // Email (design email 3.3): test luôn dùng transport giả trong bộ nhớ (không đọc SMTP_HOST). Cố
  // định địa chỉ web và người gửi để link / header trong test không phụ thuộc api/.env của máy dev.
  process.env["WEB_URL"] = "http://localhost:3000";
  process.env["SMTP_FROM"] = "Sân thể thao <no-reply@sfm.local>";
};

// Chặn chạy nhầm vào database dev / thật: tên database phải kết thúc bằng "_test".
export const assertTestDatabaseUrl = (url = process.env["DATABASE_URL"]): string => {
  const name = url ? new URL(url).pathname.replace(/^\//, "") : "";
  if (!name.endsWith("_test")) {
    throw new Error(`Database cho test phải có tên kết thúc bằng "_test" (đang là "${name}")`);
  }
  return name;
};

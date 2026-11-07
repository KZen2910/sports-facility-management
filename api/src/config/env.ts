import "dotenv/config";
import { z } from "zod";

// Đọc và kiểm tra biến môi trường một lần khi khởi động.
// Thiếu hoặc sai biến nào thì dừng app ngay, thay vì lỗi lúc đang chạy.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().startsWith("mysql://"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET phải dài ít nhất 32 ký tự"),
  ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  // Số lớp proxy đứng trước API (Railway, Nginx...). 0 = không tin X-Forwarded-For.
  // Đặt sai thì rate limit theo IP bị lách (quá lớn) hoặc mọi người chung 1 IP (quá nhỏ).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Biến môi trường không hợp lệ:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = {
  ...parsed.data,
  allowedOrigins: parsed.data.ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};

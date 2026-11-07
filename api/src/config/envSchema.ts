import { z } from "zod";

// Quy tắc biến môi trường. Tách khỏi env.ts (nơi đọc process.env và dừng app) để test được.

// JWT_SECRET đã xuất hiện công khai trong repo (.env.example, test, CI): không được dùng khi production.
const KNOWN_SECRETS = new Set([
  "thay_bang_chuoi_ngau_nhien_it_nhat_32_ky_tu",
  "test_only_jwt_secret_do_not_use_in_production_0123456789",
  "ci_only_secret_with_at_least_32_characters",
]);
const PLACEHOLDER_MARKERS = ["thay_bang", "test_only", "ci_only"];

const isPublicSecret = (secret: string) =>
  KNOWN_SECRETS.has(secret) || PLACEHOLDER_MARKERS.some((m) => secret.includes(m));

const envSchema = z
  .object({
    // Bắt buộc khai báo: thiếu thì không âm thầm chạy chế độ development (cookie mất Secure)
    NODE_ENV: z.enum(["development", "test", "production"], {
      error: "NODE_ENV bắt buộc, một trong: development, test, production",
    }),
    PORT: z.coerce.number().int().positive().default(5000),
    DATABASE_URL: z.string().startsWith("mysql://"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET phải dài ít nhất 32 ký tự"),
    ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
    // Số lớp proxy đứng trước API (Railway, Nginx...). 0 = không tin X-Forwarded-For.
    // Đặt sai thì rate limit theo IP bị lách (quá lớn) hoặc mọi người chung 1 IP (quá nhỏ).
    TRUST_PROXY: z
      .string()
      .regex(/^\d+$/, "TRUST_PROXY phải là số nguyên ≥ 0")
      .transform(Number)
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== "production") return;
    if (isPublicSecret(v.JWT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET đang là chuỗi mẫu / test, không dùng được khi production. " +
          "Sinh chuỗi mới: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
      });
    }
    if (v.TRUST_PROXY === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUST_PROXY"],
        message: "TRUST_PROXY bắt buộc khi production: số lớp proxy trước API (Railway: 1)",
      });
    }
  })
  .transform((v) => ({ ...v, TRUST_PROXY: v.TRUST_PROXY ?? 0 }));

export type Env = z.infer<typeof envSchema> & { allowedOrigins: string[] };

export type ParseEnvResult = { ok: true; env: Env } | { ok: false; errors: string[] };

export const parseEnv = (source: Record<string, string | undefined>): ParseEnvResult => {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }
  return {
    ok: true,
    env: {
      ...parsed.data,
      allowedOrigins: parsed.data.ALLOWED_ORIGINS.split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    },
  };
};

import { z } from "zod";

// Quy tắc biến môi trường. Tách khỏi env.ts (nơi đọc process.env và dừng app) để test được.

// JWT_SECRET (và chuỗi mẫu INTERNAL_API_KEY) đã xuất hiện công khai trong repo (.env.example, test, CI): không được dùng khi production.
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
    // Khoá bí mật dùng chung giữa api và web (server Next). Next gửi kèm header
    // x-internal-key + x-client-ip để rate limit đếm theo IP người dùng thật thay vì IP server Next.
    // Tuỳ chọn khi dev/test; bắt buộc khi production. Chuỗi rỗng coi như không đặt.
    INTERNAL_API_KEY: z
      .string()
      .optional()
      .transform((v) => (v === "" ? undefined : v))
      .pipe(z.string().min(32, "INTERNAL_API_KEY phải dài ít nhất 32 ký tự").optional()),
    // Tài khoản demo chỉ đọc (my-account M1): email phân tách dấu phẩy, không phân biệt hoa thường.
    // Người dùng có email trong danh sách không đổi được mật khẩu / hồ sơ (403
    // DEMO_ACCOUNT_READONLY). Chỉ nên đặt ở bản demo công khai; không đặt / rỗng → không chặn ai.
    DEMO_READONLY_EMAILS: z
      .string()
      .optional()
      .transform((v) =>
        (v ?? "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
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
    const internalKeyHint =
      "Sinh chuỗi mới: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\" " +
      "và đặt giống nhau ở api và web";
    if (v.INTERNAL_API_KEY === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["INTERNAL_API_KEY"],
        message: `INTERNAL_API_KEY bắt buộc khi production. ${internalKeyHint}`,
      });
    } else if (isPublicSecret(v.INTERNAL_API_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["INTERNAL_API_KEY"],
        message: `INTERNAL_API_KEY đang là chuỗi mẫu / test, không dùng được khi production. ${internalKeyHint}`,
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

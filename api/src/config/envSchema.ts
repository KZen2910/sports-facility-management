import { z } from "zod";
import { isE2eDatabaseUrl } from "./databaseName";

// Quy tắc biến môi trường. Tách khỏi env.ts (nơi đọc process.env và dừng app) để test được.

// JWT_SECRET (và chuỗi mẫu INTERNAL_API_KEY) đã xuất hiện công khai trong repo (.env.example, test, CI): không được dùng khi production.
// Giá trị mặc định của CHECKIN_QR_SECRET khi dev / test (ADR-0015): cố định, nằm trong repo nên bị cấm ở production.
export const DEV_CHECKIN_QR_SECRET = "dev_only_checkin_qr_secret_0123456789_abcdef";
// Giá trị mặc định của PASSWORD_RESET_SECRET khi dev / test (ADR-0031): cố định, nằm trong repo nên bị cấm ở production.
export const DEV_PASSWORD_RESET_SECRET = "dev_only_password_reset_secret_0123456789_abcdef";
const KNOWN_SECRETS = new Set([
  DEV_CHECKIN_QR_SECRET,
  DEV_PASSWORD_RESET_SECRET,
  "thay_bang_chuoi_ngau_nhien_it_nhat_32_ky_tu",
  "test_only_jwt_secret_do_not_use_in_production_0123456789",
  "ci_only_secret_with_at_least_32_characters",
]);
const PLACEHOLDER_MARKERS = ["thay_bang", "test_only", "ci_only", "dev_only"];

const isPublicSecret = (secret: string) =>
  KNOWN_SECRETS.has(secret) || PLACEHOLDER_MARKERS.some((m) => secret.includes(m));

// ----- Email (design email 3.3, BR-10) -----
// Chuỗi rỗng coi như không đặt (giống INTERNAL_API_KEY): .env.example để trống SMTP_USER= …
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optionalText = () => z.preprocess(emptyToUndefined, z.string().optional());

export const DEFAULT_SMTP_PORT = 1025;
export const DEFAULT_SMTP_FROM = "Sân thể thao <no-reply@sfm.local>";
export const DEFAULT_WEB_URL = "http://localhost:3000";
export const DEFAULT_EMAIL_DAILY_LIMIT = 200;
// Tên miền của SMTP_FROM mẫu: production bật email mà còn tên miền này là quên cấu hình [Q-QA-11]
const SAMPLE_FROM_DOMAIN = "sfm.local";

// "email" hoặc "Tên <email>"; không CR / LF (chống chèn header, BR-09). Tên hiển thị và địa chỉ
// KHÔNG có `,` `;` `"` (L-1): Nodemailer đọc `,` / `;` là danh sách nhiều địa chỉ, `"` làm lệch
// phần trích dẫn – "Sân, Hỗ trợ <a@b.vn>" có thể thành 2 người gửi. Trả địa chỉ email hoặc null.
const FROM_PATTERN =
  /^(?:[^<>\r\n,;"]*<\s*([^<>\s@,;"]+@[^<>\s@,;"]+)\s*>|([^<>\s@,;"]+@[^<>\s@,;"]+))$/;
export const fromAddressOf = (from: string): string | null => {
  if (/[\r\n]/.test(from)) return null;
  const m = FROM_PATTERN.exec(from.trim());
  return m ? (m[1] ?? m[2] ?? null) : null;
};

// WEB_URL chỉ là origin http(s). Tự bỏ MỘT "/" cuối; có path / query / fragment → lỗi ở mọi môi
// trường, không tự cắt (link sai thì khó phát hiện) [Q-QA-11]. Trả origin hoặc null.
export const webOriginOf = (raw: string): string | null => {
  const trimmed = raw.endsWith("/") ? raw.slice(0, -1) : raw;
  if (trimmed.includes("?") || trimmed.includes("#")) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return null;
  if (url.username !== "" || url.password !== "") return null;
  return url.origin;
};

// ----- Vận hành (bước 14): log, tài liệu API, Sentry -----
export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export const DEFAULT_LOG_LEVEL: LogLevel = "info";

const isHttpUrl = (raw: string): boolean => {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

// ----- Trợ lý AI (bước 24, ADR-0023) -----
// Ngân sách ngày: số thập phân ≥ 0, tối đa 2 chữ số lẻ. Đổi sang micro-USD SỐ NGUYÊN bằng cách tách
// chuỗi (không dùng Float): "0.5" → 500000, "1" → 1000000.
export const AI_BUDGET_PATTERN = /^\d{1,6}(\.\d{1,2})?$/;
export const DEFAULT_AI_DAILY_BUDGET_USD = "1";
export const budgetUsdToMicro = (usd: string): number => {
  const [whole = "0", frac = ""] = usd.split(".");
  return Number(whole) * 1_000_000 + Number(frac.padEnd(2, "0")) * 10_000;
};

const envSchema = z
  .object({
    // Bắt buộc khai báo: thiếu thì không âm thầm chạy chế độ development (cookie mất Secure)
    NODE_ENV: z.enum(["development", "test", "production"], {
      error: "NODE_ENV bắt buộc, một trong: development, test, production",
    }),
    PORT: z.coerce.number().int().positive().default(5000),
    DATABASE_URL: z.string().startsWith("mysql://"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET phải dài ít nhất 32 ký tự"),
    // Bí mật ký mã QR check-in (ADR-0015), riêng với JWT_SECRET. Dev / test: không đặt thì dùng giá
    // trị mặc định cố định; production bắt buộc đặt ≥ 32 ký tự, không phải chuỗi mẫu (superRefine).
    CHECKIN_QR_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32, "CHECKIN_QR_SECRET phải dài ít nhất 32 ký tự").optional(),
    ),
    // Khoá HMAC băm mã OTP đặt lại mật khẩu (ADR-0031), riêng với JWT_SECRET và CHECKIN_QR_SECRET.
    // Dev / test: không đặt thì dùng giá trị mặc định cố định; production bắt buộc (superRefine).
    PASSWORD_RESET_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32, "PASSWORD_RESET_SECRET phải dài ít nhất 32 ký tự").optional(),
    ),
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
    // Email (bước 12, design email 3.3). Không có SMTP_HOST → tắt gửi email (kể cả production).
    // NODE_ENV=test luôn dùng transport giả trong bộ nhớ, không đọc SMTP_HOST.
    SMTP_HOST: optionalText(),
    // Không đặt default ở đây: production bật email phải tự khai báo (kiểm ở superRefine), mặc
    // định gán ở transform cuối.
    SMTP_PORT: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^\d+$/, "SMTP_PORT phải là số nguyên 1–65535")
        .transform(Number)
        .pipe(
          z
            .number()
            .int()
            .min(1, "SMTP_PORT phải là số nguyên 1–65535")
            .max(65535, "SMTP_PORT phải là số nguyên 1–65535"),
        )
        .optional(),
    ),
    SMTP_SECURE: z.preprocess(
      emptyToUndefined,
      z
        .enum(["true", "false"], { error: 'SMTP_SECURE chỉ nhận "true" hoặc "false"' })
        .transform((v) => v === "true")
        .optional(),
    ),
    // Có cả hai hoặc không có cái nào (kiểm ở superRefine). Không bao giờ in giá trị.
    SMTP_USER: optionalText(),
    SMTP_PASS: optionalText(),
    SMTP_FROM: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine((v) => fromAddressOf(v) !== null, {
          message:
            'SMTP_FROM phải có dạng "email" hoặc "Tên <email>", không xuống dòng, không có , ; "',
        })
        .optional(),
    ),
    // Tổng số email / 24 giờ (cửa sổ trượt) cho CẢ hệ thống (M-2): chặn dùng API gửi thư hàng loạt
    // tới nhiều địa chỉ khác nhau (hạn mức 20 / người nhận không chặn được). Đếm trong bộ nhớ.
    EMAIL_DAILY_LIMIT: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^\d+$/, "EMAIL_DAILY_LIMIT phải là số nguyên ≥ 1")
        .transform(Number)
        .pipe(z.number().int().min(1, "EMAIL_DAILY_LIMIT phải là số nguyên ≥ 1"))
        .optional(),
    ),
    WEB_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine((v) => webOriginOf(v) !== null, {
          message:
            "WEB_URL phải là origin http(s), không có đường dẫn / query (vd. https://sfm.example)",
        })
        .transform((v) => webOriginOf(v) ?? v)
        .optional(),
    ),
    // ----- Vận hành (bước 14) -----
    // Mức log pino. Mặc định "info". "silent" tắt log (không khuyến nghị khi production).
    LOG_LEVEL: z.preprocess(
      emptyToUndefined,
      z.enum(LOG_LEVELS, { error: `LOG_LEVEL chỉ nhận: ${LOG_LEVELS.join(", ")}` }).optional(),
    ),
    // Tài liệu API (/api/docs). Không đặt → bật khi NODE_ENV khác production, tắt khi production.
    // "true" bật cả khi production; "false" tắt ở mọi môi trường.
    API_DOCS_ENABLED: z.preprocess(
      emptyToUndefined,
      z
        .enum(["true", "false"], { error: 'API_DOCS_ENABLED chỉ nhận "true" hoặc "false"' })
        .transform((v) => v === "true")
        .optional(),
    ),
    // Sentry (tuỳ chọn). Không có SENTRY_DSN → không khởi tạo Sentry, không gửi gì (CI không cần).
    // Không in giá trị DSN trong thông báo lỗi.
    SENTRY_DSN: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine((v) => isHttpUrl(v), {
          message: "SENTRY_DSN phải là URL http(s) lấy từ Sentry (Settings → Client Keys (DSN))",
        })
        .optional(),
    ),
    // Tên môi trường hiện trên Sentry (vd. production, demo). Mặc định = NODE_ENV.
    SENTRY_ENVIRONMENT: optionalText(),
    // Phiên bản (vd. mã commit). Railway có sẵn RAILWAY_GIT_COMMIT_SHA, dùng khi không đặt.
    SENTRY_RELEASE: optionalText(),
    RAILWAY_GIT_COMMIT_SHA: optionalText(),
    // Chỉ cho test E2E: nhân hạn mức rate limit luồng web thường (rateLimitRelax.ts). Khoá an toàn:
    // bật mà database không kết thúc bằng "_e2e" thì API không khởi động. Không đặt → false.
    E2E_RELAX_RATE_LIMIT: z.preprocess(
      emptyToUndefined,
      z
        .enum(["1", "true"], { error: 'E2E_RELAX_RATE_LIMIT chỉ nhận "1" hoặc "true"' })
        .transform(() => true)
        .optional(),
    ),
    // ----- Trợ lý AI (bước 24, ADR-0023) -----
    // Công tắc tổng. Mặc định false. AI_ENABLED=true mà thiếu ANTHROPIC_API_KEY → AI tắt, ghi cảnh báo
    // lúc khởi động (chỉ tên biến), KHÔNG dừng app.
    AI_ENABLED: z.preprocess(
      emptyToUndefined,
      z
        .enum(["true", "false"], { error: 'AI_ENABLED chỉ nhận "true" hoặc "false"' })
        .transform((v) => v === "true")
        .optional(),
    ),
    // Khoá API Anthropic: bí mật, chuỗi rỗng coi như không đặt. KHÔNG bao giờ in giá trị.
    ANTHROPIC_API_KEY: optionalText(),
    AI_DAILY_BUDGET_USD: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(
          AI_BUDGET_PATTERN,
          "AI_DAILY_BUDGET_USD phải là số ≥ 0, tối đa 2 chữ số lẻ (ví dụ 1 hoặc 0.5)",
        )
        .optional(),
    ),
    // Chỉ cho E2E (TQ-7): dùng mô hình giả theo kịch bản cố định. Khoá an toàn: bật mà database không
    // kết thúc bằng "_e2e" thì API không khởi động.
    AI_FAKE_MODEL: z.preprocess(
      emptyToUndefined,
      z
        .enum(["1", "true"], { error: 'AI_FAKE_MODEL chỉ nhận "1" hoặc "true"' })
        .transform(() => true)
        .optional(),
    ),
    // ----- MCP server (bước 25, ADR-0024) -----
    // Công tắc riêng của endpoint /api/mcp và API token cá nhân. Mặc định false (dev / test). Không
    // dùng khoá AI nào: mô hình chạy ở ứng dụng của người dùng. production + true bắt buộc WEB_URL https.
    MCP_ENABLED: z.preprocess(
      emptyToUndefined,
      z
        .enum(["true", "false"], { error: 'MCP_ENABLED chỉ nhận "true" hoặc "false"' })
        .transform((v) => v === "true")
        .optional(),
    ),
    // Tải ảnh lên Cloudinary (media-upload, ADR-0028). Đủ cả 3 biến hoặc không có biến nào (kiểm ở
    // superRefine): thiếu một phần → dừng khởi động, tránh "bật nửa vời". Không có → MEDIA_DISABLED.
    // NODE_ENV=test luôn dùng bản giả. Không bao giờ in giá trị.
    CLOUDINARY_CLOUD_NAME: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(
          /^[a-z0-9_-]{1,64}$/,
          "CLOUDINARY_CLOUD_NAME chỉ gồm a-z, 0-9, _ và - (tối đa 64 ký tự)",
        )
        .optional(),
    ),
    CLOUDINARY_API_KEY: optionalText(),
    CLOUDINARY_API_SECRET: optionalText(),
    // Thư mục gốc trên Cloudinary; mặc định sfm/<NODE_ENV> để tách ảnh dev / prod
    MEDIA_FOLDER: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(
          /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/,
          "MEDIA_FOLDER chỉ gồm chữ, số, _ - và dấu /",
        )
        .max(60)
        .optional(),
    ),
  })
  .superRefine((v, ctx) => {
    const cloudinary = [
      ["CLOUDINARY_CLOUD_NAME", v.CLOUDINARY_CLOUD_NAME],
      ["CLOUDINARY_API_KEY", v.CLOUDINARY_API_KEY],
      ["CLOUDINARY_API_SECRET", v.CLOUDINARY_API_SECRET],
    ] as const;
    const missing = cloudinary.filter(([, value]) => value === undefined);
    if (missing.length > 0 && missing.length < cloudinary.length) {
      for (const [name] of missing) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message:
            "CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET phải có đủ cả ba hoặc để trống cả ba",
        });
      }
    }
    if (v.AI_FAKE_MODEL === true && !isE2eDatabaseUrl(v.DATABASE_URL)) {
      ctx.addIssue({
        code: "custom",
        path: ["AI_FAKE_MODEL"],
        message:
          'AI_FAKE_MODEL chỉ được bật khi tên database (trong DATABASE_URL) kết thúc bằng "_e2e"; ' +
          "không đặt biến này ở môi trường thật",
      });
    }
    if (v.E2E_RELAX_RATE_LIMIT === true && !isE2eDatabaseUrl(v.DATABASE_URL)) {
      ctx.addIssue({
        code: "custom",
        path: ["E2E_RELAX_RATE_LIMIT"],
        message:
          'E2E_RELAX_RATE_LIMIT chỉ được bật khi tên database (trong DATABASE_URL) kết thúc bằng "_e2e"; ' +
          "không đặt biến này ở môi trường thật",
      });
    }
    // Mọi môi trường: cặp tài khoản SMTP đủ cả hai hoặc không có (không in giá trị)
    if ((v.SMTP_USER === undefined) !== (v.SMTP_PASS === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: [v.SMTP_USER === undefined ? "SMTP_USER" : "SMTP_PASS"],
        message: "SMTP_USER và SMTP_PASS phải có cả hai hoặc để trống cả hai",
      });
    }
    if (v.NODE_ENV !== "production") return;
    // Production BẬT email (có SMTP_HOST): bắt buộc tự khai báo, không dùng mặc định (TL-6).
    // Không có SMTP_HOST → email tắt, không bắt gì thêm (CI production-smoke vẫn chạy).
    if (v.SMTP_HOST !== undefined) {
      const need = "bắt buộc khi production bật email (có SMTP_HOST)";
      if (v.SMTP_PORT === undefined) {
        ctx.addIssue({ code: "custom", path: ["SMTP_PORT"], message: `SMTP_PORT ${need}` });
      }
      if (v.SMTP_FROM === undefined) {
        ctx.addIssue({ code: "custom", path: ["SMTP_FROM"], message: `SMTP_FROM ${need}` });
      } else {
        const domain = fromAddressOf(v.SMTP_FROM)?.split("@").pop()?.toLowerCase();
        if (domain === SAMPLE_FROM_DOMAIN) {
          ctx.addIssue({
            code: "custom",
            path: ["SMTP_FROM"],
            message: `SMTP_FROM còn tên miền mẫu ${SAMPLE_FROM_DOMAIN}, đổi sang tên miền gửi thật`,
          });
        }
      }
      if (v.WEB_URL === undefined) {
        ctx.addIssue({ code: "custom", path: ["WEB_URL"], message: `WEB_URL ${need}` });
      } else if (!v.WEB_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["WEB_URL"],
          message: "WEB_URL phải là https:// khi production bật email",
        });
      }
    }
    if (isPublicSecret(v.JWT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET đang là chuỗi mẫu / test, không dùng được khi production. " +
          "Sinh chuỗi mới: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
      });
    }
    const qrHint =
      "Sinh chuỗi mới: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\" " +
      "(khác JWT_SECRET)";
    if (v.CHECKIN_QR_SECRET === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["CHECKIN_QR_SECRET"],
        message: `CHECKIN_QR_SECRET bắt buộc khi production. ${qrHint}`,
      });
    } else if (isPublicSecret(v.CHECKIN_QR_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["CHECKIN_QR_SECRET"],
        message: `CHECKIN_QR_SECRET đang là chuỗi mẫu / test, không dùng được khi production. ${qrHint}`,
      });
    } else if (v.CHECKIN_QR_SECRET === v.JWT_SECRET) {
      // ADR-0015: hai khoá riêng để lộ một khoá không kéo theo khoá kia
      ctx.addIssue({
        code: "custom",
        path: ["CHECKIN_QR_SECRET"],
        message: `CHECKIN_QR_SECRET không được trùng JWT_SECRET. ${qrHint}`,
      });
    }
    const resetHint =
      "Sinh chuỗi mới: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\" " +
      "(khác JWT_SECRET và CHECKIN_QR_SECRET)";
    if (v.PASSWORD_RESET_SECRET === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["PASSWORD_RESET_SECRET"],
        message: `PASSWORD_RESET_SECRET bắt buộc khi production. ${resetHint}`,
      });
    } else if (isPublicSecret(v.PASSWORD_RESET_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["PASSWORD_RESET_SECRET"],
        message: `PASSWORD_RESET_SECRET đang là chuỗi mẫu / test, không dùng được khi production. ${resetHint}`,
      });
    } else if (
      v.PASSWORD_RESET_SECRET === v.JWT_SECRET ||
      v.PASSWORD_RESET_SECRET === v.CHECKIN_QR_SECRET
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["PASSWORD_RESET_SECRET"],
        message: `PASSWORD_RESET_SECRET không được trùng JWT_SECRET hay CHECKIN_QR_SECRET. ${resetHint}`,
      });
    }
    if (v.NODE_ENV === "production" && v.MCP_ENABLED === true) {
      if (v.WEB_URL === undefined || !v.WEB_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["WEB_URL"],
          message: "WEB_URL phải là https:// khi production bật MCP_ENABLED (địa chỉ máy chủ MCP)",
        });
      }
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
  .transform((v) => ({
    ...v,
    TRUST_PROXY: v.TRUST_PROXY ?? 0,
    CHECKIN_QR_SECRET: v.CHECKIN_QR_SECRET ?? DEV_CHECKIN_QR_SECRET,
    PASSWORD_RESET_SECRET: v.PASSWORD_RESET_SECRET ?? DEV_PASSWORD_RESET_SECRET,
    SMTP_PORT: v.SMTP_PORT ?? DEFAULT_SMTP_PORT,
    SMTP_SECURE: v.SMTP_SECURE ?? false,
    SMTP_FROM: v.SMTP_FROM ?? DEFAULT_SMTP_FROM,
    WEB_URL: v.WEB_URL ?? DEFAULT_WEB_URL,
    EMAIL_DAILY_LIMIT: v.EMAIL_DAILY_LIMIT ?? DEFAULT_EMAIL_DAILY_LIMIT,
    LOG_LEVEL: v.LOG_LEVEL ?? DEFAULT_LOG_LEVEL,
    // Đặt rõ thì theo biến; không đặt thì chỉ bật khi không phải production
    apiDocsEnabled: v.API_DOCS_ENABLED ?? v.NODE_ENV !== "production",
    SENTRY_ENVIRONMENT: v.SENTRY_ENVIRONMENT ?? v.NODE_ENV,
    SENTRY_RELEASE: v.SENTRY_RELEASE ?? v.RAILWAY_GIT_COMMIT_SHA,
    E2E_RELAX_RATE_LIMIT: v.E2E_RELAX_RATE_LIMIT ?? false,
    AI_ENABLED: v.AI_ENABLED ?? false,
    MCP_ENABLED: v.MCP_ENABLED ?? false,
    MEDIA_FOLDER: v.MEDIA_FOLDER ?? `sfm/${v.NODE_ENV}`,
    AI_FAKE_MODEL: v.AI_FAKE_MODEL ?? false,
    AI_DAILY_BUDGET_USD: v.AI_DAILY_BUDGET_USD ?? DEFAULT_AI_DAILY_BUDGET_USD,
    // Ngân sách ngày, micro-USD số nguyên (1 USD = 1.000.000)
    aiDailyBudgetMicroUsd: budgetUsdToMicro(v.AI_DAILY_BUDGET_USD ?? DEFAULT_AI_DAILY_BUDGET_USD),
  }));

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

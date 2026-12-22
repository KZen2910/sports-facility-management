// Content-Security-Policy cho `headers()` của next.config.ts (ADR-0040). Hàm thuần để test được;
// next.config.ts import bằng đường dẫn tương đối (không dùng alias "@/").
//
// Không dùng nonce: nonce buộc mọi trang thành dynamic (phá ISR của /venues/[slug]) nên script-src
// giữ 'unsafe-inline' cho script nhúng của Next và script đầu trang (theme, season-init, JSON-LD).
// Phần còn lại vẫn chặn được: script từ nguồn ngoài, object / embed, iframe, <base>, form gửi ra ngoài,
// kết nối tới máy chủ lạ, bị nhúng vào trang khác.

import { readSentryDsn } from "./sentry";

type Env = Record<string, string | undefined>;

const CLOUDINARY_IMG_HOST = "https://res.cloudinary.com";

/**
 * Origin của DSN Sentry (trình duyệt gửi lỗi tới đó); thiếu / sai → null (không mở thêm nguồn nào).
 * Dùng lại `readSentryDsn` rồi chỉ nhận host dạng chữ-số-chấm-gạch (+ cổng): host có `*`, `;`, `'`,
 * khoảng trắng… không được chèn vào header.
 */
export function sentryOrigin(dsn: string | undefined): string | null {
  const value = readSentryDsn(dsn);
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^[a-z0-9.-]+(:\d+)?$/i.test(url.host) ? url.origin : null;
  } catch {
    return null;
  }
}

/** Chuỗi CSP. Chỉ development / test mới nới: thêm 'unsafe-eval' (React / Next dev cần) và ws: (HMR). Mọi giá trị khác (kể cả thiếu) là chặt. */
export function buildCsp(env: Env = process.env): string {
  const loose = env.NODE_ENV === "development" || env.NODE_ENV === "test";
  const sentry = sentryOrigin(env.NEXT_PUBLIC_SENTRY_DSN);
  // Chỉ nâng http → https khi site thật chạy https: bản `next start` trên http://localhost (CI, máy dev)
  // mà nâng cấp thì mọi tài nguyên cùng origin bị chuyển sang https và hỏng.
  const upgrade = !loose && (env.SITE_URL ?? "").trim().toLowerCase().startsWith("https://");

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(loose ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", CLOUDINARY_IMG_HOST]],
    ["font-src", ["'self'"]],
    // Trình duyệt chỉ gọi /api/... cùng origin (rewrites, ADR-0002) và SSE cùng origin (ADR-0017).
    ["connect-src", ["'self'", ...(sentry ? [sentry] : []), ...(loose ? ["ws:", "wss:"] : [])]],
    ["worker-src", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (upgrade) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

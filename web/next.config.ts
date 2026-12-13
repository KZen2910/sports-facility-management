import path from "node:path";
import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { assertSiteUrl, parseDevOrigins, resolveApiUrl } from "./src/lib/env-config";
import { configuredCloudName, mediaRemotePatterns } from "./src/lib/media-config";
import { securityHeaders } from "./src/lib/security-headers";

// Địa chỉ API chỉ dùng ở server (rewrites, server component); trình duyệt không thấy biến này.
// Kiểm tra lúc build và lúc `next start` (Next nạp lại file này): production có INTERNAL_API_KEY thì
// bắt buộc https:// (TH-B, docs/features/auth/design.md mục 2.12).
const apiUrl = resolveApiUrl(process.env);
// Production thiếu / sai SITE_URL thì dừng ngay (T-1), không lặng lẽ dùng http://localhost:3000.
// Bỏ qua `next typegen` (npm run typecheck): lệnh này cũng nạp config với NODE_ENV=production và
// PHASE_PRODUCTION_BUILD nhưng chỉ sinh kiểu route, không dùng SITE_URL.
if (!process.argv.includes("typegen")) assertSiteUrl(process.env);

const nextConfig: NextConfig = {
  // Tắt Cache Components: thiết kế đã duyệt dùng route segment config (`revalidate` cho ISR
  // ở /venues/[slug], `dynamic = "force-dynamic"` cho trang cần đăng nhập), hai cấu hình
  // này báo lỗi khi bật Cache Components.
  cacheComponents: false,
  // Mã build cho cache của service worker (public/sw.js?v=...): mỗi bản build một cache riêng, bản cũ
  // bị xoá khi bản mới kích hoạt. Vercel có sẵn mã commit; chỗ khác dùng thời điểm build.
  env: {
    NEXT_PUBLIC_BUILD_ID:
      process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? Date.now().toString(36),
  },
  // Mở `next dev` qua IP LAN (thử trên điện thoại): Next chặn tải JS dev từ hostname lạ nên form không
  // hydrate. Khai báo hostname trong DEV_ALLOWED_ORIGINS (tách dấu phẩy), không ghi cứng IP ở đây.
  allowedDevOrigins: parseDevOrigins(process.env.DEV_ALLOWED_ORIGINS),
  experimental: {
    // TB-A: mặc định rewrites so khớp KHÔNG phân biệt hoa thường, còn matcher của proxy.ts thì có.
    // `/API/auth/login` từng đi qua rewrites tới API mà không qua proxy.ts (không xoá / đặt lại header
    // nội bộ). Cờ này làm rewrites (và redirects, headers nếu thêm sau) phân biệt hoa thường giống
    // matcher, nên `/API/...` không khớp rewrite nào → 404. Trang trong app/ vốn đã phân biệt
    // (`/LOGIN` → 404), nên không route nào khác đổi hành vi.
    caseSensitiveRoutes: true,
    // Bước 14: TẮT inlineCss (BUG-03 từng bật). Khi bật, Next chèn toàn bộ CSS (~108 KB chưa nén) vào
    // <style> VÀ lặp lại 2 lần trong payload RSC của trang: HTML trang chủ ~417 KB, mỗi trang tải lại CSS,
    // trình duyệt phải parse thêm. Tắt: HTML ~75 KB, CSS là file riêng được cache giữa các trang.
    // Lighthouse Mobile đo lại (docs/lighthouse.md): / 99–100, chi tiết cụm 97–98.
    inlineCss: false,
  },
  turbopack: {
    // Repo có package-lock.json ở thư mục gốc (Prettier, Husky): chỉ định gốc là web/
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // next/image: 60 cho ảnh cụm sân tải ưu tiên (LCP điện thoại, VENUE_PRIORITY_IMAGE_QUALITY), 75 mặc định
  // Ảnh cụm sân tải lên (media-upload): chỉ cho tối ưu ảnh từ cloud của dự án; thiếu biến thì [] (không sập build)
  images: {
    qualities: [60, 75],
    remotePatterns: mediaRemotePatterns(configuredCloudName()),
  },
  // Header theo đường dẫn (T-1 admin-bookings: Referrer-Policy same-origin cho /admin).
  async headers() {
    return securityHeaders();
  },
  // ADR-0002: trình duyệt gọi /api/... cùng domain với web, Next chuyển tiếp sang API.
  // Cookie phiên là cookie bên thứ nhất nên SameSite=Lax chạy được trên mọi trình duyệt.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

// Sentry (bước 14): bọc config để build có release / source map. Chỉ tải source map lên Sentry khi có
// SENTRY_AUTH_TOKEN (máy dev, CI không có secret vẫn build được, không tải gì). SDK chỉ khởi tạo khi có
// NEXT_PUBLIC_SENTRY_DSN (src/instrumentation*.ts). Tắt telemetry của plugin Sentry.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim() || undefined;

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryAuthToken,
  telemetry: false,
  silent: !process.env.CI,
  sourcemaps: { disable: !sentryAuthToken, deleteSourcemapsAfterUpload: true },
  release: { create: Boolean(sentryAuthToken), finalize: Boolean(sentryAuthToken) },
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});

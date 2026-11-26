import { initSentry } from "@/lib/sentry";

// Chạy trong trình duyệt trước khi trang hydrate (Next 16). Sentry chỉ được tải (import động, chunk
// riêng) khi build có NEXT_PUBLIC_SENTRY_DSN; không có DSN thì không tải SDK, trang không thêm JS.
void initSentry(
  process.env.NEXT_PUBLIC_SENTRY_DSN,
  process.env.NODE_ENV,
  () => import("@sentry/nextjs"),
);

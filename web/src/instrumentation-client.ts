import { config as zodConfig } from "zod/v4/core";
import { start, type RouterTransitionType } from "@/lib/nav-progress";
import { initSentry } from "@/lib/sentry";

// CSP (ADR-0040): Zod 4 thử `new Function("")` để biên dịch trước bộ kiểm tra; CSP không có
// 'unsafe-eval' chặn lệnh đó (Zod bắt lỗi và dùng đường thường) nhưng trình duyệt vẫn ghi một vi phạm
// vào console. `jitless` bỏ thăm dò này. Phải đặt trước khi schema nào được tạo / chạy.
zodConfig({ jitless: true });

// Chạy trong trình duyệt trước khi trang hydrate (Next 16). Sentry chỉ được tải (import động, chunk
// riêng) khi build có NEXT_PUBLIC_SENTRY_DSN; không có DSN thì không tải SDK, trang không thêm JS.
void initSentry(
  process.env.NEXT_PUBLIC_SENTRY_DSN,
  process.env.NODE_ENV,
  () => import("@sentry/nextjs"),
);

/**
 * Hook chính thức của Next 16: chạy khi bắt đầu mọi lượt chuyển trang của router (Link, router.push /
 * replace, Back / Forward). Bật thanh tải (ui-shell US-05); <NavProgress> tắt khi trang mới vào.
 * Không thay bằng loading.tsx ở gốc app/ (làm mất redirect 307, commit 499e945). Nếu sau này dùng
 * Sentry.captureRouterTransitionStart thì gọi cả hai trong hàm này.
 */
export function onRouterTransitionStart(url: string, type?: RouterTransitionType): void {
  start(url, type);
}

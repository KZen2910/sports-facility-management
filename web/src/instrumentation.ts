import type { Instrumentation } from "next";
import { initSentry, readSentryDsn } from "@/lib/sentry";

// Next gọi register() một lần khi server (Node hoặc edge) khởi động. "@sentry/nextjs" tự chọn bản
// server / edge theo môi trường. Không có NEXT_PUBLIC_SENTRY_DSN → không tải SDK (bước 14).
export async function register() {
  await initSentry(
    process.env.NEXT_PUBLIC_SENTRY_DSN,
    process.env.NODE_ENV,
    () => import("@sentry/nextjs"),
  );
}

/** Lỗi khi render Server Component, route handler, proxy: gửi Sentry (đã lọc dữ liệu nhạy cảm ở beforeSend). */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!readSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN)) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  captureRequestError(...args);
};

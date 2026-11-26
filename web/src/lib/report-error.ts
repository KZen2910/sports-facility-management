"use client";

import { useEffect } from "react";
import { readSentryDsn } from "./sentry";

// Lỗi bị error.tsx (error boundary của React) bắt không tới window.onerror, nên Sentry ở trình duyệt
// không tự thấy: error.tsx gọi useReportError. Lỗi có `digest` là lỗi render ở server, đã được
// onRequestError (instrumentation.ts) gửi rồi → bỏ qua để không gửi hai lần. Không có DSN → không làm
// gì, không tải SDK.

/** true khi lỗi cần gửi từ trình duyệt (lỗi phía trình duyệt, không có digest của server). */
export function shouldReportClientError(error: unknown, dsn: string | undefined): boolean {
  if (!readSentryDsn(dsn)) return false;
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest !== "string";
}

export function useReportError(error: unknown): void {
  useEffect(() => {
    if (!shouldReportClientError(error, process.env.NEXT_PUBLIC_SENTRY_DSN)) return;
    void import("@sentry/nextjs").then(({ captureException }) => captureException(error));
  }, [error]);
}

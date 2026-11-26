"use client";

import { ErrorState } from "@/components/layout/error-state";
import { useReportError } from "@/lib/report-error";
import { LOAD_ERROR } from "@/features/browse/errors";

// Lỗi tải danh sách cụm sân (API lỗi / không chạy / 429). Ở production lỗi từ Server Component chỉ
// còn message chung, nên câu thông báo cố định; không hiện mã HTTP (design venue-browse 2.9).
// `retry` của Next tải lại dữ liệu server rồi render lại phần bị lỗi.
export default function VenuesError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <ErrorState
      title={LOAD_ERROR.venues}
      message="Máy chủ đang bận hoặc mạng không ổn định. Vui lòng thử lại sau ít phút."
      onRetry={retry}
    />
  );
}

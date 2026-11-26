"use client";

import { ErrorState } from "@/components/layout/error-state";
import { useReportError } from "@/lib/report-error";

// Lỗi khi render /account/bookings ở server (không có thì app/account/error.tsx "Không tải được hồ
// sơ" bắt thay). Lỗi tải danh sách đơn ở trình duyệt do MyBookingsBody tự hiện (SectionError).
export default function MyBookingsError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <ErrorState
      title="Không tải được danh sách đơn"
      message="Máy chủ đang gặp sự cố hoặc mạng không ổn định. Vui lòng thử lại."
      onRetry={retry}
    />
  );
}

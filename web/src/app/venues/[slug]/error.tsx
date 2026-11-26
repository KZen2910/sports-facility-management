"use client";

import { ErrorState } from "@/components/layout/error-state";
import { useReportError } from "@/lib/report-error";

// API lỗi / không chạy khi render trang chi tiết (lần đầu hoặc lúc làm mới ISR). Không hiện mã HTTP.
export default function VenueError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <ErrorState
      title="Không tải được thông tin cụm sân"
      message="Máy chủ đang bận hoặc mạng không ổn định. Vui lòng thử lại sau ít phút."
      onRetry={retry}
    />
  );
}

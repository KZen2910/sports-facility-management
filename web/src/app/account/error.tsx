"use client";

import { ErrorState } from "@/components/layout/error-state";
import { useReportError } from "@/lib/report-error";

// Lỗi khi render /account hoặc trang con ở server (ví dụ API không chạy khi hỏi /api/auth/me) – AC-04.5.
// Không hiện chi tiết kỹ thuật (BR-14). retry() render lại phần trang lỗi.
export default function AccountError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <ErrorState
      title="Không tải được hồ sơ"
      message="Máy chủ đang gặp sự cố hoặc mạng không ổn định. Vui lòng thử lại."
      onRetry={retry}
    />
  );
}

"use client";

import { ErrorState } from "@/components/layout/error-state";
import { useReportError } from "@/lib/report-error";

// Lỗi khi render trang ở server (ví dụ API không chạy khi layout hỏi /api/auth/me).
// Không hiện chi tiết kỹ thuật cho người dùng (BR-16). Ở production, lỗi từ Server Component tới đây
// chỉ còn message chung + digest, nên không đọc được error.code: lỗi "dự đoán được" như API báo
// quá nhiều request (429) được trả thành trạng thái riêng (getAreaAccess → "busy") thay vì ném lỗi.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  return (
    <ErrorState
      title="Không tải được trang"
      message="Máy chủ đang gặp sự cố hoặc mạng không ổn định. Vui lòng thử lại."
      onRetry={retry}
    />
  );
}

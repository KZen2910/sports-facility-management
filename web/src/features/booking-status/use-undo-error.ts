"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { toast } from "@/lib/toast";
import { isAuthError, undoErrorMessage } from "./errors";

/**
 * Xử lý lỗi của hoàn tác chạy từ toast (không có hộp thoại để báo): phiên hết → /login?next=…; còn
 * lại toast tiếng Việt theo mã (đơn giữ trạng thái sau thao tác, dữ liệu đã tải lại ở mutation).
 */
export function useUndoErrorHandler(): (error: unknown) => void {
  const router = useRouter();
  return useCallback(
    (error: unknown) => {
      if (isAuthError(error)) {
        const { pathname, search } = window.location;
        router.push(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
        return;
      }
      toast.error(undoErrorMessage(error));
    },
    [router],
  );
}

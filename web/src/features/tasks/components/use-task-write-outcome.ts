"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { loginHref, type TaskErrorOutcome } from "../errors";

type Handlers = {
  /** Sau khi đã toast câu 404 / 409 (đóng sheet, tải lại bảng / danh sách…). */
  onStale?: () => void;
  /** Trước khi refresh để AreaGate hiện "Không có quyền" (đóng sheet…). */
  onForbidden?: () => void;
};

/**
 * Một chỗ xử lý kết quả lỗi ghi của /admin/tasks và /staff/tasks (kéo thả, menu, sheet, xoá, nút
 * chuyển bước): 401 → /login?next=<URL hiện tại>; 403 vai trò → refresh; 404 / 409 → toast câu của
 * `outcome` + `onStale`. Trả câu lỗi khi nơi gọi tự hiện (`inline`), còn lại null.
 */
export function useTaskWriteOutcome() {
  const router = useRouter();
  return useCallback(
    (outcome: TaskErrorOutcome, handlers: Handlers = {}): string | null => {
      switch (outcome.kind) {
        case "login":
          router.push(loginHref());
          return null;
        case "forbidden":
          handlers.onForbidden?.();
          router.refresh();
          return null;
        case "stale":
          handlers.onStale?.();
          toast.error(outcome.message);
          return null;
        case "inline":
          return outcome.message;
      }
    },
    [router],
  );
}

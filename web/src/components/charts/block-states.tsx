import type { ReactNode } from "react";
import { CircleAlert, Inbox, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// Trạng thái lỗi / rỗng của một khối (dùng chung cho /admin và /admin/analytics, ADR-0033). Chuyển từ
// features/admin-dashboard/components/block-states.tsx; chỗ cũ re-export nên hành vi không đổi.

export const BLOCK_ERROR_DESCRIPTION = "Kiểm tra kết nối mạng rồi bấm Thử lại.";

/** Lỗi một khối: thông báo đỏ + nút "Thử lại" chỉ tải lại khối đó. */
export function BlockError({
  title,
  onRetry,
  description = BLOCK_ERROR_DESCRIPTION,
}: {
  title: string;
  onRetry: () => void;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        role="alert"
        className="flex w-full items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-200"
      >
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">{title}</p>
          <p>{description}</p>
        </div>
      </div>
      <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onRetry}>
        <RotateCcw aria-hidden="true" />
        Thử lại
      </Button>
    </div>
  );
}

/** Rỗng một khối: viền nét đứt, icon + câu hướng dẫn (+ link). */
export function BlockEmpty({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-ring px-4 py-6 text-center">
      <Inbox className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{message}</p>
      {action}
    </div>
  );
}

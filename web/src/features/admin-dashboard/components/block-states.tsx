import type { ReactNode } from "react";
import { CircleAlert, Inbox, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import { BLOCK_ERROR_DESCRIPTION } from "../errors";

// Khung thẻ và trạng thái lỗi / rỗng dùng chung cho các khối của trang tổng quan (ui-design
// "Thành phần": thẻ bo 12, viền, padding 16 trên điện thoại / 24 từ 1024px; BlockError, BlockEmpty).

/** Thẻ khối: tiêu đề h2 (h3 trong Figma) + phụ đề + hành động bên phải. */
export function DashboardCard({
  id,
  title,
  subtitle,
  action,
  busy,
  className,
  children,
}: {
  id: string;
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  /** Đang tải dữ liệu mới nhưng còn giữ dữ liệu cũ: mờ + aria-busy (không nháy skeleton). */
  busy?: boolean;
  /** Thêm class cho thẻ (ví dụ giãn cao bằng thẻ bên cạnh ở lưới). */
  className?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={busy || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-xl border bg-background p-4 lg:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={headingId} className="text-base leading-6 font-semibold">
            {title}
          </h2>
          {subtitle}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Lỗi một khối: thông báo đỏ + nút "Thử lại" chỉ tải lại khối đó (BR-11). */
export function BlockError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        role="alert"
        className="flex w-full items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-200"
      >
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">{title}</p>
          <p>{BLOCK_ERROR_DESCRIPTION}</p>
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

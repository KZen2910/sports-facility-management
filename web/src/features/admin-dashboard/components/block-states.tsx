import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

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

// BlockError / BlockEmpty đã chuyển sang components/charts (admin-analytics FE-2), re-export để không đổi nơi dùng.
export { BlockEmpty, BlockError } from "@/components/charts/block-states";

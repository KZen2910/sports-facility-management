import type { ReactNode, RefObject } from "react";
import { cn } from "@/lib/utils";

/**
 * Khoảng cách chung của trang riêng tư (/account, /staff, /admin, đợt 4 mục 4.5): đầu trang pt-6
 * (lg:pt-10), giữa các khối gap-6 (lg:gap-8), nội dung hiện mờ dần 150ms khi vào (page-enter, tắt khi
 * giảm chuyển động; chỉ trang riêng tư nên không ảnh hưởng LCP của trang công khai). Viết nguyên chuỗi
 * để Tailwind quét được.
 */
export const PAGE_SPACING = "page-enter gap-6 pt-6 pb-6 lg:gap-8 lg:pt-10 lg:pb-10";

type PageHeaderProps = {
  title: ReactNode;
  /** Dòng phụ dưới tiêu đề (mô tả, số kết quả). */
  description?: ReactNode;
  /** Nút / link bên phải; xuống dòng dưới tiêu đề ở 375px. */
  actions?: ReactNode;
  /** Breadcrumb hiện phía trên tiêu đề. */
  breadcrumbs?: ReactNode;
  /** `sm` (32/36 mọi cỡ, trang có nút thao tác) hoặc `lg` (32/36 → 48/52, Tổng quan, Kanban). */
  size?: "sm" | "lg";
  /** Cho trang cần đưa focus về tiêu đề (đổi trang, đóng sheet); h1 luôn có tabIndex -1. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  className?: string;
  /**
   * Chủ đề Noel: đánh dấu đầu trang để CSS vẽ nhành nhựa ruồi vào dải đệm phía trên (chỉ ≥ lg). Chỉ thêm
   * thuộc tính + lớp `relative`, không thêm chữ.
   */
  season?: boolean;
  /**
   * Khung trang trí dùng chung cho mọi chủ đề (tet-theme AC-07.5): chỉ thêm `data-season-frame`, chủ đề nào
   * muốn vẽ thì viết luật trong `<id>.css`. Khác `season` (Noel, slot `page-head`) nên Noel không đổi.
   */
  frame?: string;
};

/**
 * Đầu trang riêng tư: h1 (đúng một h1 mỗi trang), mô tả phụ và vùng nút bên phải, xuống dòng gọn
 * ở 375px. Thay các tiêu đề viết tay ở từng trang.
 */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  size = "sm",
  headingRef,
  className,
  season = false,
  frame,
}: PageHeaderProps) {
  return (
    <div
      data-season-slot={season ? "page-head" : undefined}
      data-season-frame={frame}
      className={cn(
        "flex flex-wrap items-end justify-between gap-x-4 gap-y-3",
        season && "relative",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        {breadcrumbs}
        <h1
          ref={headingRef}
          tabIndex={-1}
          className={cn(
            "break-words text-balance focus-visible:outline-none",
            size === "lg" ? "type-h1" : "type-h1-sm",
          )}
        >
          {title}
        </h1>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

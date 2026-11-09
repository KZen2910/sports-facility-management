"use client";

import { Badge } from "@/components/ui/badge";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

// Thành phần nhỏ dùng chung cho các màn hình cụm sân / sân con / môn. EmptyState, ConfirmDialog nằm
// ở components/feedback (dùng chung với bảng giá).

/** Lớp cho nút bấm: cao 44px trên điện thoại (TC-221), gọn lại trên máy tính. */
export const TOUCH_BUTTON = TOUCH_TARGET;

/** Nhãn trạng thái "Đang hoạt động" / "Ngừng hoạt động". */
export function StatusBadge({ active, className }: { active: boolean; className?: string }) {
  return (
    <Badge
      variant={active ? "secondary" : "outline"}
      className={cn(
        active
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          : "text-muted-foreground",
        className,
      )}
    >
      {active ? "Đang hoạt động" : "Ngừng hoạt động"}
    </Badge>
  );
}

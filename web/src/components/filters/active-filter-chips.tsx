"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

// Hàng chip "Đang lọc" dùng chung (Kanban, đơn đặt sân, khách hàng – design wave5 2.4): mỗi chip có
// nút ✕ (aria-label "Bỏ lọc <chip>") và một nút xoá tất cả. Không có chip nào → không hiện gì.

export type FilterChip = { key: string; label: string };

type Props = {
  chips: readonly FilterChip[];
  onRemove: (key: string) => void;
  onClearAll: () => void;
  /** Chữ nút xoá tất cả. */
  clearLabel?: string;
  /** Tên nhóm cho trình đọc màn hình. */
  ariaLabel?: string;
  className?: string;
};

export function ActiveFilterChips({
  chips,
  onRemove,
  onClearAll,
  clearLabel = "Xoá tất cả bộ lọc",
  ariaLabel = "Bộ lọc đang áp dụng",
  className,
}: Props) {
  if (chips.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex h-9 items-center gap-0.5 rounded-full border bg-background pr-1 pl-3 text-sm font-medium"
        >
          {chip.label}
          <button
            type="button"
            className="flex size-8 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`Bỏ lọc ${chip.label}`}
            onClick={() => onRemove(chip.key)}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
      <Button type="button" variant="ghost" className={TOUCH_TARGET} onClick={onClearAll}>
        {clearLabel}
      </Button>
    </div>
  );
}

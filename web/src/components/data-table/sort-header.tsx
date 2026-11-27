"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { CELL } from "./data-table-frame";

// Tiêu đề cột sắp xếp được (design wave5 2.2). Cột đang sắp: aria-sort + mũi tên. Cột không có kiểu
// sắp xếp nào ở API thì KHÔNG dùng component này (tiêu đề chữ thường, không nút).

export type SortDirection = "ascending" | "descending";

type Props = {
  label: string;
  /** Chiều đang sắp của cột này; null = URL đang sắp theo cột khác. */
  direction: SortDirection | null;
  /** Mô tả việc nút làm, ví dụ "sắp xếp theo tên A–Z" (ghép sau tên cột thành aria-label). */
  actionLabel: string;
  onSort: () => void;
  className?: string;
};

export function SortHeader({ label, direction, actionLabel, onSort, className }: Props) {
  const Arrow = direction === "descending" ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      aria-sort={direction ?? undefined}
      className={cn(CELL, "font-medium whitespace-nowrap", className)}
    >
      <button
        type="button"
        aria-label={`${label}, ${actionLabel}`}
        onClick={onSort}
        className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {label}
        {direction && <Arrow className="size-3.5" aria-hidden="true" />}
      </button>
    </th>
  );
}

/** Tiêu đề cột thường (không sắp được). */
export function PlainHeader({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th scope="col" className={cn(CELL, "font-medium whitespace-nowrap", className)}>
      {children}
    </th>
  );
}

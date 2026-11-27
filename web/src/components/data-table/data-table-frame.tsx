"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useTableDensity } from "./density";

// Khung bảng dữ liệu admin (design wave5 2.1, 2.3): bảng cuộn TRONG khung (không cuộn ngang trang),
// tiêu đề dính đầu khung, mật độ Gọn / Thoáng qua thuộc tính data-density để ô tự đổi khoảng cách.

/** Khoảng đệm ô theo mật độ (Thoáng py-2 như trước, Gọn py-1.5). */
export const CELL = "px-3 py-2 group-data-[density=compact]/table:py-1.5";

/** Nút thao tác trong ô: Gọn thì thấp hơn ở màn hình rộng (chuột). */
export const ROW_ACTION = "lg:group-data-[density=compact]/table:h-7";

/** `thead` dính: nền trắng, viền dưới bằng bóng (viền thật biến mất khi dính). */
export const STICKY_HEAD =
  "sticky top-0 z-10 bg-background text-left shadow-[0_1px_0_var(--border)]";

export function DataTableFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { density } = useTableDensity();
  return (
    <div
      data-density={density}
      data-testid="data-table-frame"
      // scroll-pt: phần tử nhận focus khi Tab xuống dòng dưới không bị tiêu đề dính che
      className={cn(
        "group/table max-h-[max(24rem,calc(100dvh-14rem))] scroll-pt-12 overflow-auto rounded-lg border",
        density === "compact" && "text-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

// Khối lỗi gọn cho một vùng trong trang (đã có h1): câu chính + nút "Thử lại". Mặc định tải lại dữ
// liệu server của trang (router.refresh). Không hiện mã HTTP hay chi tiết kỹ thuật.
export function SectionError({
  title,
  message,
  onRetry,
  retry = true,
}: {
  title: string;
  message?: string;
  onRetry?: () => void;
  /** false: không có nút "Thử lại" (ví dụ cụm sân đã ngừng nhận đặt). */
  retry?: boolean;
}) {
  const router = useRouter();
  return (
    <div
      role="alert"
      data-tour-state="error"
      className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center"
    >
      <TriangleAlert className="size-8 text-destructive" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      {message && <p className="max-w-sm text-sm text-muted-foreground">{message}</p>}
      {retry && (
        <Button
          variant="outline"
          className={TOUCH_TARGET}
          onClick={() => (onRetry ? onRetry() : router.refresh())}
        >
          <RotateCcw aria-hidden="true" />
          Thử lại
        </Button>
      )}
    </div>
  );
}

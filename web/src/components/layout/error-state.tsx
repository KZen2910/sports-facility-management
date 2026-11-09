"use client";

import { useRouter } from "next/navigation";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  title: string;
  message: string;
  /** Mặc định tải lại dữ liệu server của trang (router.refresh). error.tsx truyền `retry` của Next. */
  onRetry?: () => void;
  /** Mặc định h1 (lỗi cả trang). Lỗi một phần trong trang đã có h1 thì truyền "h2". */
  headingLevel?: "h1" | "h2";
};

/** Khối báo lỗi cả trang kèm nút "Thử lại". Không hiện mã HTTP hay chi tiết kỹ thuật (BR-16). */
export function ErrorState({ title, message, onRetry, headingLevel = "h1" }: ErrorStateProps) {
  const router = useRouter();
  const Heading = headingLevel;
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <TriangleAlert className="size-12 text-destructive" aria-hidden="true" />
      <Heading className="text-xl font-semibold">{title}</Heading>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button onClick={() => (onRetry ? onRetry() : router.refresh())}>
        <RotateCcw aria-hidden="true" />
        Thử lại
      </Button>
    </div>
  );
}

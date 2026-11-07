"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

// Lỗi khi render trang ở server (ví dụ API không chạy khi layout hỏi /api/auth/me).
// Không hiện chi tiết kỹ thuật cho người dùng (BR-16).
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <TriangleAlert className="size-12 text-destructive" aria-hidden="true" />
      <h1 className="text-xl font-semibold">Không tải được trang</h1>
      <p className="text-sm text-muted-foreground">
        Máy chủ đang gặp sự cố hoặc mạng không ổn định. Vui lòng thử lại.
      </p>
      <Button onClick={() => retry()}>
        <RotateCcw aria-hidden="true" />
        Thử lại
      </Button>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";

type Status = "idle" | "copied" | "failed";

/**
 * Nút sao chép vào clipboard. Có `aria-label` riêng (`label`); kết quả báo bằng vùng `role="status"`.
 * Clipboard bị chặn / lỗi → hướng dẫn chọn và sao chép tay (không vỡ giao diện), gọi `onFail` để
 * nơi dùng bôi đen nội dung giúp người dùng.
 */
export function CopyButton({
  text,
  label,
  onFail,
}: {
  text: string;
  label: string;
  onFail?: () => void;
}) {
  const [status, setStatus] = useState<Status>("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
      onFail?.();
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        aria-label={label}
        onClick={() => void copy()}
      >
        {status === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        Sao chép
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {status === "copied" && "Đã sao chép"}
        {status === "failed" &&
          "Không sao chép tự động được. Hãy chọn nội dung rồi sao chép bằng tay."}
      </span>
    </div>
  );
}

"use client";

import { RotateCcw, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import type { ScanOutcome } from "../scan-outcome";
import { ScanResultBanner } from "./scan-result-banner";

// Thẻ lỗi xác minh mã (ui-polish-2 4.4): dải theo tông + câu chi tiết + nút. "Thử lại" CHỈ ở lỗi tạm
// thời (temporary); "Quét mã khác" luôn có. role="alert" là nguồn đọc DUY NHẤT của lỗi xác minh.

export function ScanErrorState({
  outcome,
  message,
  onRetry,
  onScanAgain,
}: {
  outcome: ScanOutcome;
  message: string;
  onRetry: () => void;
  onScanAgain: () => void;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card",
        outcome.dashed && "border-dashed",
      )}
    >
      <ScanResultBanner outcome={outcome} />
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm">{message}</p>
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          {outcome.retry && (
            <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onRetry}>
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          )}
          <Button type="button" className={TOUCH_TARGET} onClick={onScanAgain}>
            <ScanLine aria-hidden="true" />
            Quét mã khác
          </Button>
        </div>
      </div>
    </div>
  );
}

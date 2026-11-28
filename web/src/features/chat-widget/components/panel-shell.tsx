"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MASCOT_NAME } from "../config";
import { PANEL_BASE_CLASS, PANEL_ID, panelBottomClass } from "./panel-layout";

type Props = {
  variant: "loading" | "error";
  navRem: number;
  onClose: () => void;
  onRetry?: () => void;
};

/**
 * Khung chờ (tầng 0): hiện ngay khi bấm nút nổi lúc chunk khung chat đang tải (hoặc đang chờ biết
 * ai đang đăng nhập), và khi tải lỗi. Trạng thái "đang tải": khung + 2 bong bóng skeleton. Trạng
 * thái "lỗi": thông báo tiếng Việt + nút Thử lại. Không dùng Radix (giữ nhẹ); Esc đóng được.
 */
export function PanelShell({ variant, navRem, onClose, onRetry }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      id={PANEL_ID}
      role="dialog"
      aria-label={`Trò chuyện với ${MASCOT_NAME}`}
      aria-busy={variant === "loading"}
      className={cn(PANEL_BASE_CLASS, panelBottomClass(navRem))}
    >
      <div className="flex items-center gap-3 bg-secondary p-3">
        <div
          aria-hidden="true"
          className="size-24 shrink-0 animate-pulse rounded-full bg-muted sm:size-20"
        />
        <p className="text-base font-semibold text-secondary-foreground">{MASCOT_NAME}</p>
        <button
          type="button"
          aria-label="Đóng trò chuyện"
          onClick={onClose}
          className="focus-ring ml-auto inline-flex size-10 items-center justify-center rounded-full text-secondary-foreground hover:bg-background/60"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {variant === "loading" ? (
        <div role="status" className="flex flex-1 flex-col gap-3 p-3">
          <span className="sr-only">Đang tải khung chat</span>
          <div
            aria-hidden="true"
            className="h-12 w-4/5 animate-pulse rounded-2xl rounded-tl-sm bg-muted"
          />
          <div
            aria-hidden="true"
            className="h-9 w-3/5 animate-pulse rounded-2xl rounded-tl-sm bg-muted"
          />
        </div>
      ) : (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <p className="text-sm">Không mở được khung chat. Kiểm tra kết nối rồi thử lại.</p>
          <button
            type="button"
            onClick={onRetry}
            className="focus-ring inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}

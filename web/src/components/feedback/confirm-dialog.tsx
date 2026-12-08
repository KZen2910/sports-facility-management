"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TOUCH_TARGET } from "@/lib/touch";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Chữ nút đóng; mặc định "Huỷ" (hộp huỷ đơn dùng "Giữ lại" để khỏi nhầm với "Huỷ đơn"). */
  cancelLabel?: string;
  onConfirm: () => void;
  /** Đang gửi: khoá nút, không cho đóng giữa chừng. */
  pending?: boolean;
  /** Đang tải dữ liệu cần cho câu xác nhận (ví dụ số đơn sắp tới mới nhất). */
  loading?: boolean;
  destructive?: boolean;
  /** Khối lỗi / ghi chú dưới nội dung (ví dụ lỗi mạng khi huỷ đơn: hộp vẫn mở). */
  children?: ReactNode;
  /** Chặn focus tự trả về nút đã mở hộp (ví dụ nút đó biến mất sau khi huỷ đơn). */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * Hộp thoại xác nhận (ngừng hoạt động / mở lại, đổi giờ mở cửa). Nút xác nhận không tự đóng hộp
 * thoại: nơi gọi đóng khi thao tác thành công, để lỗi vẫn hiện trong hộp thoại nếu có.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Huỷ",
  onConfirm,
  pending = false,
  loading = false,
  destructive = false,
  children,
  onCloseAutoFocus,
}: ConfirmDialogProps) {
  // Hộp thoại điều khiển bằng `open` không có AlertDialogTrigger nên Radix không biết trả focus về đâu
  // (triggerRef rỗng, focus rơi về <body>). Ghi lại phần tử được focus cuối cùng khi hộp đang đóng.
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) return;
    const remember = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) openerRef.current = event.target;
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, [open]);

  const restoreFocus = (event: Event) => {
    if (onCloseAutoFocus) return onCloseAutoFocus(event);
    event.preventDefault();
    if (openerRef.current?.isConnected) openerRef.current.focus();
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent onCloseAutoFocus={restoreFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2 text-sm text-muted-foreground">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel className={TOUCH_TARGET} disabled={pending}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            // Nút nguy hiểm tô đặc (đủ tương phản AA trên chân hộp xám, xem biến thể destructiveSolid)
            className={TOUCH_TARGET}
            variant={destructive ? "destructiveSolid" : "default"}
            disabled={pending || loading}
            aria-busy={pending}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

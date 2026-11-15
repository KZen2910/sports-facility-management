"use client";

import type { ReactNode } from "react";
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
import { cn } from "@/lib/utils";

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
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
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
            // Nút nguy hiểm tô đặc (chữ trắng trên đỏ ≈ 4,8:1): biến thể destructive mặc định (chữ đỏ
            // trên nền đỏ nhạt, đặt trên chân hộp xám) chỉ ≈ 4,3:1, axe báo thiếu tương phản AA.
            className={cn(
              TOUCH_TARGET,
              destructive && "bg-destructive text-white hover:bg-destructive/90",
            )}
            variant={destructive ? "destructive" : "default"}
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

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
import { Badge } from "@/components/ui/badge";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

// Thành phần nhỏ dùng chung cho các màn hình cụm sân / sân con / môn.

/** Lớp cho nút bấm: cao 44px trên điện thoại (TC-221), gọn lại trên máy tính. */
export const TOUCH_BUTTON = TOUCH_TARGET;

/** Nhãn trạng thái "Đang hoạt động" / "Ngừng hoạt động". */
export function StatusBadge({ active, className }: { active: boolean; className?: string }) {
  return (
    <Badge
      variant={active ? "secondary" : "outline"}
      className={cn(
        active
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          : "text-muted-foreground",
        className,
      )}
    >
      {active ? "Đang hoạt động" : "Ngừng hoạt động"}
    </Badge>
  );
}

/** Khối trạng thái rỗng: câu chính, hướng dẫn và nút hành động. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
      <span className="text-muted-foreground [&_svg]:size-10">{icon}</span>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  /** Đang gửi: khoá nút, không cho đóng giữa chừng. */
  pending?: boolean;
  /** Đang tải dữ liệu cần cho câu xác nhận (ví dụ số đơn sắp tới mới nhất). */
  loading?: boolean;
  destructive?: boolean;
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
  onConfirm,
  pending = false,
  loading = false,
  destructive = false,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2 text-sm text-muted-foreground">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={TOUCH_BUTTON} disabled={pending}>
            Huỷ
          </AlertDialogCancel>
          <AlertDialogAction
            className={TOUCH_BUTTON}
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

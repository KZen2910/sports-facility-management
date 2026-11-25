"use client";

import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  /** Câu lỗi khi xoá không được (hộp vẫn mở). */
  error: string | null;
  onConfirm: () => void;
  onCloseAutoFocus?: (event: Event) => void;
};

/** Hộp "Xoá công việc này?" dùng chung cho menu "⋯" trên bảng và nút "Xoá việc" trong sheet. */
export function DeleteTaskDialog({
  open,
  onOpenChange,
  pending,
  error,
  onConfirm,
  onCloseAutoFocus,
}: Props) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Xoá công việc này?"
      description="Không khôi phục được."
      confirmLabel="Xoá việc"
      destructive
      pending={pending}
      onConfirm={onConfirm}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {error && <FormAlert message={error} />}
    </ConfirmDialog>
  );
}

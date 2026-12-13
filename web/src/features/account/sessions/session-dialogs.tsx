"use client";

import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { deviceLabel } from "./session-label";
import type { SessionItem } from "./sessions-api";

// Hai hộp xác nhận của danh sách phiên (account-tabs 9.7): đăng xuất một thiết bị / mọi thiết bị khác.

export function RevokeSessionDialog({
  target,
  pending,
  onClose,
  onConfirm,
}: {
  target: SessionItem | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Đăng xuất thiết bị này?"
      description={
        target
          ? `${deviceLabel(target)} sẽ bị đăng xuất. Người dùng thiết bị đó cần đăng nhập lại.`
          : ""
      }
      confirmLabel="Đăng xuất"
      destructive
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}

export function RevokeOthersDialog({
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Đăng xuất mọi thiết bị khác?"
      description="Tất cả thiết bị khác sẽ bị đăng xuất. Thiết bị này vẫn đăng nhập."
      confirmLabel="Đăng xuất mọi thiết bị khác"
      destructive
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}

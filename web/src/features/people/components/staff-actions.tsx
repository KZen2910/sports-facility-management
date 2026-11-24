"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { useSetStaffStatus, type useResetStaffPassword } from "../api";
import { actionErrorOutcome, loginHref } from "../errors";
import type { StaffItem } from "../types";

// Hộp xác nhận "Đặt lại mật khẩu" và "Ngừng hoạt động / Mở lại" của một nhân viên (people design
// 4.1, US-04, US-07). Nút xác nhận không tự đóng hộp: thành công mới đóng; lỗi tạm thời / demo /
// 429 báo trong hộp; nhân viên không còn (404) hoặc trạng thái đã đổi (409) → đóng, toast, tải lại.

type CloseProps = { onClose: () => void; onCloseAutoFocus?: (event: Event) => void };

/** Giữ nhân viên cuối để chữ trong hộp không đổi trong lúc hộp mờ dần khi đóng. */
function useShown(staff: StaffItem | null): StaffItem | null {
  const [shown, setShown] = useState(staff);
  if (staff !== null && staff !== shown) setShown(staff);
  return shown;
}

/** Xử lý lỗi chung: trả câu cần hiện trong hộp, hoặc null khi đã xử lý (chuyển trang / đóng). */
function useActionError(onClose: () => void) {
  const router = useRouter();
  return (error: unknown): string | null => {
    const outcome = actionErrorOutcome(error);
    switch (outcome.kind) {
      case "login":
        router.push(loginHref());
        return null;
      case "forbidden":
        onClose();
        router.refresh();
        return null;
      case "stale":
        onClose();
        toast.error(outcome.message);
        return null;
      case "inline":
        return outcome.message;
    }
  };
}

export function ResetPasswordDialog({
  staff,
  reset,
  onClose,
  onCloseAutoFocus,
}: CloseProps & {
  staff: StaffItem | null;
  /** Mutation do trang giữ: kết quả (mật khẩu tạm) hiện ở hộp "Mật khẩu tạm" sau khi hộp này đóng. */
  reset: ReturnType<typeof useResetStaffPassword>;
}) {
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);
  const handleError = useActionError(onClose);
  const shown = useShown(staff);
  if (staff === null && banner !== null) setBanner(null);

  const confirm = () => {
    if (!staff || lockRef.current || reset.isPending) return;
    lockRef.current = true;
    setBanner(null);
    reset.mutate(staff.id, {
      onSuccess: () => {
        lockRef.current = false;
        onClose();
      },
      onError: (error) => {
        lockRef.current = false;
        setBanner(handleError(error));
      },
    });
  };

  return (
    <ConfirmDialog
      open={staff !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Đặt lại mật khẩu cho ${shown?.name ?? "nhân viên"}?`}
      description={
        <>
          <p>Nhân viên sẽ bị đăng xuất khỏi mọi thiết bị. Mật khẩu cũ không dùng được nữa.</p>
          <p>Hệ thống tạo mật khẩu tạm mới và hiện một lần.</p>
        </>
      }
      confirmLabel={reset.isPending ? "Đang đặt lại…" : "Đặt lại mật khẩu"}
      cancelLabel="Giữ lại"
      pending={reset.isPending}
      onConfirm={confirm}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {banner && <FormAlert message={banner} />}
    </ConfirmDialog>
  );
}

export function StaffStatusDialog({
  staff,
  onClose,
  onCloseAutoFocus,
}: CloseProps & { staff: StaffItem | null }) {
  const status = useSetStaffStatus();
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);
  const handleError = useActionError(onClose);
  const shown = useShown(staff);
  if (staff === null && banner !== null) setBanner(null);

  const deactivate = shown?.isActive ?? true;

  const confirm = () => {
    if (!staff || lockRef.current || status.isPending) return;
    lockRef.current = true;
    setBanner(null);
    status.mutate(
      { id: staff.id, isActive: !staff.isActive },
      {
        onSuccess: () => {
          lockRef.current = false;
          toast.success(
            deactivate
              ? `Đã ngừng hoạt động tài khoản ${staff.name}`
              : `Đã mở lại tài khoản ${staff.name}`,
          );
          onClose();
        },
        onError: (error) => {
          lockRef.current = false;
          setBanner(handleError(error));
        },
      },
    );
  };

  const name = shown?.name ?? "";
  return (
    <ConfirmDialog
      open={staff !== null}
      onOpenChange={(open) => !open && onClose()}
      title={deactivate ? `Ngừng hoạt động ${name}?` : `Mở lại tài khoản ${name}?`}
      description={
        deactivate ? (
          <>
            <p>Nhân viên sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được nữa.</p>
            <p>Cụm sân được gán và lịch sử check-in vẫn giữ nguyên.</p>
          </>
        ) : (
          <p>Nhân viên đăng nhập lại được bằng mật khẩu hiện tại.</p>
        )
      }
      confirmLabel={status.isPending ? "Đang lưu…" : deactivate ? "Ngừng hoạt động" : "Mở lại"}
      cancelLabel="Giữ lại"
      destructive={deactivate}
      pending={status.isPending}
      onConfirm={confirm}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {banner && <FormAlert message={banner} />}
    </ConfirmDialog>
  );
}

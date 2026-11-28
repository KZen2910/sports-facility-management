"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  REASON_MAX,
  cancelReasonFormSchema,
  reasonLength,
  type CancelReasonFormOutput,
  type CancelReasonFormValues,
} from "@/lib/validation/admin-bookings";
import { cancelErrorOutcome, type CancelTarget } from "../errors";

// Hộp xác nhận huỷ kèm lý do bắt buộc (design 4.3, AC-03.1..03.5, BR-06), dùng cho huỷ một đơn và
// huỷ phần còn lại của chuỗi. Ô "Lý do huỷ" (React Hook Form + Zod, cùng schema / cách đếm với API):
// bộ đếm "n/300" = normalizeReason(value).length; xuống dòng gõ được nhưng gửi đi là một dòng.
// "Giữ lại" nhận focus khi mở (Radix AlertDialog), Esc = "Giữ lại". Chống gửi 2 lần: cờ useRef đặt
// ĐỒNG BỘ trước khi gọi API + ConfirmDialog khoá nút và không cho đóng khi đang gửi. Lỗi tạm thời
// giữ hộp mở và giữ nguyên nội dung ô.

export type SubmitCallbacks = { onSuccess: () => void; onError: (error: unknown) => void };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  target: CancelTarget;
  /** Chữ nút xác nhận; mặc định "Huỷ đơn". */
  confirmLabel?: string;
  pending: boolean;
  /** Gửi lý do đã chuẩn hoá; nơi gọi tự toast khi thành công. */
  submit: (reason: string, callbacks: SubmitCallbacks) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

export function CancelReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  target,
  confirmLabel = "Huỷ đơn",
  pending,
  submit,
  onCloseAutoFocus,
}: Props) {
  const router = useRouter();
  const id = useId();
  const reasonId = `${id}-reason`;
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);
  // Hộp có thể bị đóng từ ngoài (bảng chi tiết chặn Esc lọt xuống, BUG-01): bỏ câu báo cũ để lần mở
  // sau không hiện lại (điều chỉnh state trong lúc render, không cần effect).
  if (!open && banner !== null) setBanner(null);

  const form = useForm<CancelReasonFormValues, unknown, CancelReasonFormOutput>({
    resolver: zodResolver(cancelReasonFormSchema),
    defaultValues: { reason: "" },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { register, handleSubmit, control, setError, reset, formState } = form;
  const count = reasonLength(useWatch({ control, name: "reason" }));
  const error = formState.errors.reason;

  useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending]);

  const close = (clear: boolean) => {
    setBanner(null);
    if (clear) reset({ reason: "" });
    onOpenChange(false);
  };

  // zodResolver trả giá trị ĐÃ parse: `reason` đã chuẩn hoá (NFC, trim, gộp khoảng trắng) – gửi đúng
  // giá trị API sẽ lưu, không parse lại.
  const onValid = (values: CancelReasonFormOutput) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBanner(null);
    submit(values.reason, {
      onSuccess: () => close(true),
      onError: (err) => {
        lockRef.current = false;
        const outcome = cancelErrorOutcome(err, target);
        switch (outcome.kind) {
          case "login":
            return; // useAuthRedirect của nơi gọi chuyển trang
          case "forbidden":
            close(false);
            router.refresh();
            return;
          case "field":
            setError("reason", { message: outcome.message }, { shouldFocus: true });
            return;
          case "inline":
            setBanner(outcome.message);
            return;
          case "toast":
            close(true);
            toast.error(outcome.message);
        }
      },
    });
  };

  const describedBy = [`${reasonId}-count`, `${reasonId}-desc`, error && `${reasonId}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close(false))}
      title={title}
      description={description}
      confirmLabel={pending ? "Đang huỷ…" : confirmLabel}
      cancelLabel="Giữ lại"
      destructive
      pending={pending}
      onConfirm={() => void handleSubmit(onValid)()}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(onValid)();
        }}
        className="flex flex-col gap-3"
      >
        <Field data-invalid={!!error}>
          <div className="flex items-baseline justify-between gap-2">
            <FieldLabel htmlFor={reasonId}>Lý do huỷ</FieldLabel>
            <span
              id={`${reasonId}-count`}
              className={cn(
                "text-xs tabular-nums",
                count > REASON_MAX ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              <span className="sr-only">Đã nhập </span>
              {count}/{REASON_MAX}
              <span className="sr-only"> ký tự</span>
            </span>
          </div>
          <Textarea
            id={reasonId}
            rows={3}
            className="min-h-24"
            aria-invalid={!!error}
            aria-describedby={describedBy}
            readOnly={pending}
            {...register("reason")}
          />
          <FieldDescription id={`${reasonId}-desc`}>
            Khách sẽ thấy lý do này trong Đơn của tôi
          </FieldDescription>
          <FieldError id={`${reasonId}-error`} errors={[error]} />
        </Field>
        {banner && <FormAlert message={banner} />}
      </form>
    </ConfirmDialog>
  );
}

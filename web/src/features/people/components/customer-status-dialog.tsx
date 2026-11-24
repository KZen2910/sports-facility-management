"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api";
import { parseFieldErrors } from "@/lib/form-errors";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { REASON_MAX, reasonLength } from "@/lib/validation/admin-bookings";
import {
  deactivateCustomerFormSchema,
  type DeactivateCustomerBody,
  type DeactivateCustomerFormValues,
} from "@/lib/validation/people";
import { useSetCustomerStatus } from "../api";
import { actionErrorOutcome, loginHref } from "../errors";
import type { CustomerDetail } from "../types";

// Hộp "Ngừng hoạt động" / "Mở lại" của khách trong bảng chi tiết (people design 4.2, US-07, BR-14).
// Ngừng: câu "Khách có n đơn sắp tới", ô chọn "Huỷ luôn các đơn sắp tới" (mặc định không chọn, ẩn
// khi 0 đơn); chọn → ô lý do bắt buộc (bộ đếm n/300, cùng schema với API). Bỏ chọn → KHÔNG gửi
// `reason` dù đã gõ (Q-QA-03). Toast theo `cancelledCount` của API (0 → không ghi "huỷ 0 đơn",
// Q-QA-02). Chống gửi 2 lần như hộp huỷ đơn: cờ đồng bộ + ConfirmDialog khoá khi đang gửi.

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Khách đang xem (giữ nguyên trong lúc hộp đóng dần). */
  customer: CustomerDetail | null;
  onCloseAutoFocus?: (event: Event) => void;
};

export const deactivatedMessage = (cancelledCount: number): string =>
  cancelledCount > 0
    ? `Đã ngừng hoạt động tài khoản và huỷ ${cancelledCount} đơn`
    : "Đã ngừng hoạt động tài khoản";

export function CustomerStatusDialog({ open, onOpenChange, customer, onCloseAutoFocus }: Props) {
  const router = useRouter();
  const uid = useId();
  const status = useSetCustomerStatus();
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);
  if (!open && banner !== null) setBanner(null);

  const form = useForm<DeactivateCustomerFormValues, unknown, DeactivateCustomerBody>({
    resolver: zodResolver(deactivateCustomerFormSchema),
    defaultValues: { cancelUpcoming: false, reason: "" },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { control, register, handleSubmit, setError, reset, formState } = form;
  const cancelUpcoming = useWatch({ control, name: "cancelUpcoming" });
  const count = reasonLength(useWatch({ control, name: "reason" }));
  const reasonError = formState.errors.reason;

  // Mỗi lần mở bắt đầu từ "không huỷ đơn", ô lý do trống
  useEffect(() => {
    if (open) reset({ cancelUpcoming: false, reason: "" });
  }, [open, reset]);

  const deactivate = customer?.isActive ?? true;
  const upcoming = customer?.stats.upcomingCount ?? 0;
  const pending = status.isPending;

  const send = (body: DeactivateCustomerBody | { isActive: true }) => {
    if (!customer || lockRef.current || pending) return;
    lockRef.current = true;
    setBanner(null);
    status.mutate(
      { id: customer.id, body },
      {
        onSuccess: (result) => {
          lockRef.current = false;
          toast.success(
            body.isActive ? "Đã mở lại tài khoản" : deactivatedMessage(result.cancelledCount),
          );
          onOpenChange(false);
        },
        onError: (error) => {
          lockRef.current = false;
          if (isApiError(error) && error.code === "BAD_REQUEST") {
            const [reason] = parseFieldErrors(error.details, ["reason"]);
            if (reason) {
              setError("reason", { message: reason.message }, { shouldFocus: true });
              return;
            }
          }
          const outcome = actionErrorOutcome(error);
          switch (outcome.kind) {
            case "login":
              router.push(loginHref());
              return;
            case "forbidden":
              onOpenChange(false);
              router.refresh();
              return;
            case "stale":
              onOpenChange(false);
              toast.error(outcome.message);
              return;
            case "inline":
              setBanner(outcome.message);
          }
        },
      },
    );
  };

  const confirm = () => {
    if (!deactivate) {
      send({ isActive: true });
      return;
    }
    void handleSubmit(send)();
  };

  const name = customer?.name ?? "";
  const reasonId = `${uid}-reason`;
  const describedBy = [`${reasonId}-count`, `${reasonId}-desc`, reasonError && `${reasonId}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={deactivate ? `Ngừng hoạt động ${name}?` : `Mở lại tài khoản ${name}?`}
      description={
        deactivate ? (
          <>
            <p className="font-medium text-foreground">
              {upcoming > 0 ? `Khách có ${upcoming} đơn sắp tới` : "Khách không có đơn sắp tới"}
            </p>
            <p>
              Khách bị đăng xuất và không đăng nhập, đặt sân được nữa. Lịch sử đơn vẫn giữ nguyên.
            </p>
          </>
        ) : (
          <p>Khách đăng nhập lại được bằng mật khẩu cũ. Đơn đã huỷ không được khôi phục.</p>
        )
      }
      confirmLabel={pending ? "Đang lưu…" : deactivate ? "Ngừng hoạt động" : "Mở lại"}
      cancelLabel="Giữ lại"
      destructive={deactivate}
      pending={pending}
      onConfirm={confirm}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {deactivate && upcoming > 0 && (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            confirm();
          }}
          className="flex flex-col gap-3"
        >
          <Controller
            control={control}
            name="cancelUpcoming"
            render={({ field }) => (
              <Label
                htmlFor={`${uid}-cancel`}
                className={cn("cursor-pointer gap-3 leading-normal font-normal", TOUCH_MIN)}
              >
                <Checkbox
                  id={`${uid}-cancel`}
                  checked={field.value}
                  disabled={pending}
                  onCheckedChange={(value) => field.onChange(value === true)}
                />
                Huỷ luôn các đơn sắp tới
              </Label>
            )}
          />
          {cancelUpcoming && (
            <Field data-invalid={!!reasonError}>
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
                aria-invalid={!!reasonError}
                aria-describedby={describedBy}
                readOnly={pending}
                {...register("reason")}
              />
              <FieldDescription id={`${reasonId}-desc`}>
                Khách sẽ thấy lý do này trong Đơn của tôi
              </FieldDescription>
              <FieldError id={`${reasonId}-error`} errors={[reasonError]} />
            </Field>
          )}
        </form>
      )}
      {banner && <FormAlert message={banner} />}
    </ConfirmDialog>
  );
}

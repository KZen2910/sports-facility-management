"use client";

import type { ChangeEvent } from "react";
import type { FieldError as FormFieldError, UseFormRegisterReturn } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { sanitizeResetCode } from "@/lib/validation/auth";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

/**
 * Ô nhập mã xác nhận 6 số: MỘT ô (không tách 6 ô) để dán, tự điền từ thư và đọc màn hình đều dùng được.
 * Bàn phím số trên điện thoại, gợi ý mã từ tin nhắn (`one-time-code`). Mọi ký tự không phải số bị bỏ
 * ngay khi gõ / dán ("012 345", "012-345" → "012345") và cắt còn 6; giữ số 0 ở đầu vì là chuỗi.
 */
export function OtpField({
  id,
  label,
  description,
  error,
  registration,
}: {
  id: string;
  label: string;
  description?: string;
  error?: FormFieldError;
  registration: UseFormRegisterReturn;
}) {
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    event.target.value = sanitizeResetCode(event.target.value);
    return registration.onChange(event);
  };

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        // Đủ chỗ cho chuỗi dán có dấu cách / gạch; onChange rút còn 6 số
        maxLength={14}
        autoCapitalize="none"
        spellCheck={false}
        className={cn(TOUCH_TARGET, "text-center font-mono text-lg tracking-[0.35em] lg:text-base")}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        {...registration}
        onChange={onChange}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

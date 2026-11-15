import type { ComponentProps } from "react";
import type { FieldError as FormFieldError, UseFormRegisterReturn } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TOUCH_TARGET } from "@/lib/touch";

type TextFieldProps = {
  /** id của input; id lỗi / mô tả là `${id}-error`, `${id}-desc`. */
  id: string;
  label: string;
  description?: string;
  error?: FormFieldError;
  registration: UseFormRegisterReturn;
} & Pick<ComponentProps<"input">, "type" | "autoComplete" | "inputMode" | "defaultValue">;

/** Một ô nhập của form: label, input, mô tả và lỗi gắn bằng aria-describedby. */
export function TextField({
  id,
  label,
  description,
  error,
  registration,
  ...input
}: TextFieldProps) {
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        className={TOUCH_TARGET}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        {...input}
        {...registration}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

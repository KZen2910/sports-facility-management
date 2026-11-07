import type { ComponentProps } from "react";
import type { FieldError as FormFieldError, UseFormRegisterReturn } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

type TextareaFieldProps = {
  /** id của textarea; id lỗi / mô tả là `${id}-error`, `${id}-desc`. */
  id: string;
  label: string;
  description?: string;
  error?: FormFieldError;
  registration: UseFormRegisterReturn;
} & Pick<ComponentProps<"textarea">, "rows" | "maxLength" | "placeholder">;

/** Ô nhập nhiều dòng: label, textarea, mô tả và lỗi gắn bằng aria-describedby. */
export function TextareaField({
  id,
  label,
  description,
  error,
  registration,
  ...textarea
}: TextareaFieldProps) {
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        className="min-h-24"
        {...textarea}
        {...registration}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

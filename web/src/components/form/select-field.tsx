"use client";

import type { ReactNode } from "react";
import type { FieldError as FormFieldError } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { TOUCH_SELECT } from "@/lib/touch";

export type SelectOption<T extends string = string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

type SelectFieldProps<T extends string> = {
  /** id của nút mở danh sách; label trỏ vào id này. */
  id: string;
  label: string;
  value: T;
  /** Chỉ nhận giá trị trong `options` (Radix không cho chọn giá trị khác). */
  onChange: (value: T) => void;
  onBlur?: () => void;
  options: readonly SelectOption<T>[];
  placeholder?: string;
  description?: ReactNode;
  error?: FormFieldError;
  disabled?: boolean;
  name?: string;
};

/**
 * Ô chọn một giá trị (Radix Select): label, nút chọn, mô tả và lỗi gắn bằng aria-describedby.
 * Dùng với Controller của React Hook Form; chỉ chọn được giá trị trong `options`.
 */
export function SelectField<T extends string>({
  id,
  label,
  value,
  onChange,
  onBlur,
  options,
  placeholder,
  description,
  error,
  disabled,
  name,
}: SelectFieldProps<T>) {
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => onChange(next as T)}
        disabled={disabled}
        name={name}
        onOpenChange={(open) => {
          if (!open) onBlur?.();
        }}
      >
        <SelectTrigger
          id={id}
          className={cn("w-full", TOUCH_SELECT)}
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72">
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              className="min-h-11 lg:min-h-0"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

"use client";

import { useCallback, useLayoutEffect, useRef, type ChangeEvent, type Ref } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TOUCH_TARGET } from "@/lib/touch";

// Ô nhập tiền VND (admin-analytics design 4.4): hiện ngăn nghìn kiểu Việt Nam ("4.500.000") khi gõ,
// giữ giá trị là CHUỖI CHỮ SỐ ("4500000") và gửi chuỗi đó lên API (không qua number nên không lệch số
// lớn). "." hoặc "," chỉ được coi là ngăn nghìn khi đúng mẫu nhóm 3 chữ số ("4.500.000", "4,500,000"
// → "4500000"). Mọi trường hợp khác ("4.500.000,50", "4,500,000.00", "-500", chữ) GIỮ NGUYÊN chuỗi thô
// để Zod báo "Số tiền phải là số nguyên (đồng)" thay vì lặng lẽ đổi thành số khác. Vị trí con trỏ giữ
// theo số chữ số đứng trước nó nên không nhảy khi chèn dấu chấm. Có `label`, inputMode="numeric",
// nhận `ref` (React Hook Form tự focus ô lỗi) và `disabled` (khoá khi đang lưu).

export const MONEY_MAX_DIGITS = 12;

/** "4500000" → "4.500.000" (không qua Intl; chuỗi chữ số bất kỳ độ dài). */
export const groupDigits = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Chỉ giữ chữ số, bỏ số 0 đứng đầu (trừ khi chỉ có "0"), cắt tối đa MONEY_MAX_DIGITS. */
export function digitsOnly(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, MONEY_MAX_DIGITS);
  return digits.replace(/^0+(?=\d)/, "");
}

const GROUPED = /^\d{1,3}([.,]\d{3})+$/;
const MONEY_RAW_MAX = 30;

/** Chuỗi người dùng nhập → giá trị lưu: chữ số thuần, hoặc chuỗi thô (đã trim) khi không phải số hợp lệ. */
export function normalizeMoneyInput(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "" || /^\d+$/.test(trimmed) || GROUPED.test(trimmed)) return digitsOnly(trimmed);
  return trimmed.slice(0, MONEY_RAW_MAX);
}

type Props = {
  id: string;
  label: string;
  /** Chuỗi chữ số ("" = trống). */
  value: string;
  onChange: (digits: string) => void;
  onBlur?: () => void;
  error?: string;
  description?: string;
  name?: string;
  disabled?: boolean;
  ref?: Ref<HTMLInputElement>;
};

export function MoneyField({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  description,
  name,
  disabled,
  ref,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const caretDigits = useRef<number | null>(null);
  const shown = /^\d*$/.test(value) ? groupDigits(value) : value;
  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // Đặt lại con trỏ sau khi giá trị hiển thị đổi (React đặt con trỏ về cuối)
  useLayoutEffect(() => {
    const input = inputRef.current;
    const wanted = caretDigits.current;
    if (!input || wanted === null) return;
    caretDigits.current = null;
    let seen = 0;
    let pos = 0;
    while (pos < shown.length && seen < wanted) {
      if (shown[pos] !== ".") seen += 1;
      pos += 1;
    }
    input.setSelectionRange(pos, pos);
  }, [shown]);

  const handle = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    const next = normalizeMoneyInput(raw);
    // Chỉ giữ con trỏ theo chữ số khi giá trị là số (hiển thị có thể chèn dấu chấm); chuỗi thô hiện nguyên
    caretDigits.current = /^\d*$/.test(next) ? raw.slice(0, caret).replace(/\D/g, "").length : null;
    onChange(next);
  };

  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        ref={setRefs}
        id={id}
        disabled={disabled}
        name={name}
        className={TOUCH_TARGET}
        inputMode="numeric"
        autoComplete="off"
        value={shown}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        onChange={handle}
        onBlur={onBlur}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}

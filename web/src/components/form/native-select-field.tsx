import { ChevronDownIcon } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { SelectOption } from "./select-field";

// Ô chọn dùng <select> gốc của trình duyệt, cùng giao diện nút với SelectField (Radix). Dùng ở trang
// chủ (bước 14, Lighthouse Mobile): không tải / hydrate Radix Select + Popper; trên điện thoại hiện
// bảng chọn của hệ điều hành; tắt JavaScript vẫn gửi form GET được. Chỉ dùng khi không cần hiện lỗi.

type NativeSelectFieldProps = {
  /** id của <select>; label trỏ vào id này. */
  id: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
};

export function NativeSelectField({
  id,
  label,
  name,
  value,
  onChange,
  options,
}: NativeSelectFieldProps) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <select
          id={id}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "h-11 w-full appearance-none rounded-lg border border-input bg-transparent py-2 pr-8 pl-2.5 text-sm transition-colors outline-none lg:h-9",
            "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
          )}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon
          className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
    </Field>
  );
}

"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { FieldError as FormFieldError, UseFormRegisterReturn } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { passwordStrength } from "@/lib/password-strength";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

type PasswordFieldProps = {
  /** id của input; id lỗi / mô tả / độ mạnh là `${id}-error`, `${id}-desc`, `${id}-strength`. */
  id: string;
  label: string;
  description?: string;
  error?: FormFieldError;
  registration: UseFormRegisterReturn;
  /** `new-password` cho ô mật khẩu mới, `current-password` cho ô mật khẩu đang dùng. */
  autoComplete: "current-password" | "new-password";
  /**
   * Giá trị đang gõ, chỉ truyền cho ô mật khẩu MỚI (đăng ký, đổi mật khẩu): có thì hiện độ mạnh.
   * Ô mật khẩu hiện tại / nhập lại không truyền.
   */
  strengthOf?: string;
} & Pick<ComponentProps<"input">, "inputMode">;

/**
 * Ô mật khẩu có nút hiện / ẩn (đợt 4, mục 4.4) và, với ô mật khẩu mới, thanh độ mạnh 3 đoạn kèm chữ.
 * Nút mắt không cướp focus của ô nhập (chặn mousedown mặc định).
 */
export function PasswordField({
  id,
  label,
  description,
  error,
  registration,
  autoComplete,
  strengthOf,
  ...input
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const describedBy = [
    description && `${id}-desc`,
    strengthOf !== undefined && `${id}-strength`,
    error && `${id}-error`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          className={cn(TOUCH_TARGET, "pr-12 lg:pr-10")}
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          // Mật khẩu đang hiện không nên bị sửa chính tả / viết hoa tự động
          autoCapitalize="none"
          spellCheck={false}
          {...input}
          {...registration}
        />
        <button
          type="button"
          aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          aria-pressed={visible}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((value) => !value)}
          className="focus-ring absolute top-0 right-0 flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground lg:size-9"
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      {strengthOf !== undefined && <StrengthMeter id={`${id}-strength`} password={strengthOf} />}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

const SEGMENT_COLOR = {
  weak: "bg-destructive",
  fair: "bg-chart-4",
  strong: "bg-primary",
} as const;

/** Thanh 3 đoạn + chữ ("Yếu / Vừa / Mạnh"); vùng aria-live luôn có mặt để đọc được khi đổi mức. */
function StrengthMeter({ id, password }: { id: string; password: string }) {
  const strength = passwordStrength(password);
  return (
    <div id={id} aria-live="polite" className="flex min-h-5 items-center gap-2 text-sm">
      {strength && (
        <>
          <span className="flex w-24 gap-1" aria-hidden="true">
            {[1, 2, 3].map((segment) => (
              <span
                key={segment}
                className={cn(
                  "h-1.5 flex-1 rounded-full bg-muted-foreground/25",
                  segment <= strength.segments && SEGMENT_COLOR[strength.level],
                )}
              />
            ))}
          </span>
          <span className="text-muted-foreground">
            Độ mạnh: <span className="font-medium text-foreground">{strength.label}</span>
          </span>
        </>
      )}
    </div>
  );
}

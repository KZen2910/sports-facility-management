"use client";

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
  type ForgotPasswordInput,
} from "@/lib/validation/auth";
import { cn } from "@/lib/utils";
import { FORGOT_ERROR_MESSAGES, toFormError } from "../errors";
import { useRequestResetCode } from "../hooks";

const FIELDS = ["email"] as const;

/** Bước 1: nhập email, gửi mã. Link "Tôi đã có mã" sang bước 2 mà không gọi API (Q13). */
export function RequestCodeForm({
  defaultEmail,
  focusOnMount,
  onSent,
  onHaveCode,
}: {
  defaultEmail: string;
  /** Quay lại từ bước 2 (đổi email): đưa focus vào ô email. */
  focusOnMount: boolean;
  onSent: (email: string) => void;
  onHaveCode: (email: string) => void;
}) {
  const request = useRequestResetCode();
  const [banner, setBanner] = useState<string | null>(null);
  // Chặn gửi trùng ngay lập tức: isPending chỉ đổi sau lần render kế tiếp, bấm nhanh vẫn lọt qua
  const inFlight = useRef(false);

  const form = useForm<ForgotPasswordFormValues, unknown, ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: defaultEmail },
  });
  const { errors } = form.formState;
  const { setFocus } = form;

  useEffect(() => {
    if (focusOnMount) setFocus("email");
  }, [focusOnMount, setFocus]);

  const onSubmit = ({ email }: ForgotPasswordInput) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBanner(null);
    request.mutate(email, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: () => onSent(email),
      onError: (error) => {
        const result = toFormError(error, { fields: FIELDS, messages: FORGOT_ERROR_MESSAGES });
        result.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
        setBanner(result.banner);
      },
    });
  };

  const haveCode = async () => {
    if (request.isPending) return;
    setBanner(null);
    // Chỉ kiểm email hợp lệ; không gọi API gửi mã
    if (await form.trigger("email")) onHaveCode(form.getValues("email").trim().toLowerCase());
  };

  const busy = request.isPending;

  return (
    <form
      method="post"
      noValidate
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-6"
    >
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="forgot-email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          description="Nhập email bạn dùng để đăng nhập. Chúng tôi sẽ gửi mã xác nhận gồm 6 chữ số."
          error={errors.email}
          registration={form.register("email")}
        />
      </FieldGroup>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className={TOUCH_TARGET}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang gửi…" : "Gửi mã"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Đã có mã?{" "}
        <button
          type="button"
          onClick={haveCode}
          disabled={busy}
          className={cn(
            "focus-ring inline-flex items-center rounded px-1 align-middle font-medium text-primary underline-offset-4 hover:underline",
            TOUCH_MIN,
          )}
        >
          Tôi đã có mã
        </button>
      </p>
    </form>
  );
}

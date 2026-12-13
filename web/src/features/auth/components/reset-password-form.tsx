"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { PasswordField } from "@/components/form/password-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { isApiError } from "@/lib/api";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  resetPasswordFormSchema,
  type ResetPasswordFormInput,
  type ResetPasswordFormValues,
} from "@/lib/validation/auth";
import { setAuthFlash } from "../auth-flash";
import { FORGOT_ERROR_MESSAGES, RESET_ERROR_MESSAGES, toFormError } from "../errors";
import { useRequestResetCode, useResetPassword } from "../hooks";
import { useResendCountdown } from "../use-resend-countdown";
import { FormNotice } from "./form-notice";
import { OtpField } from "./otp-field";

const FIELDS = ["code", "newPassword", "confirmPassword"] as const;
const EMPTY: ResetPasswordFormValues = { code: "", newPassword: "", confirmPassword: "" };

export const RESET_DONE_NOTICE = "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới";

/** Bước 2: mã + mật khẩu mới + nhập lại. Email chỉ nằm trong state của trang (BR-15). */
export function ResetPasswordForm({
  email,
  justSent,
  onChangeEmail,
}: {
  email: string;
  /** Vào bước này ngay sau khi gửi mã: bắt đầu đếm ngược 60 giây. Từ "Tôi đã có mã" thì không. */
  justSent: boolean;
  onChangeEmail: () => void;
}) {
  const router = useRouter();
  const reset = useResetPassword();
  const resend = useRequestResetCode();
  const countdown = useResendCountdown(justSent);
  const [banner, setBanner] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  // Chặn gửi trùng ngay lập tức (isPending chỉ đổi sau lần render kế tiếp)
  const submitting = useRef(false);
  const resending = useRef(false);

  const form = useForm<ResetPasswordFormValues, unknown, ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema) as Resolver<
      ResetPasswordFormValues,
      unknown,
      ResetPasswordFormInput
    >,
    defaultValues: EMPTY,
  });
  const { errors } = form.formState;
  const { setFocus } = form;
  const newPassword = useWatch({ control: form.control, name: "newPassword" });

  useEffect(() => {
    setFocus("code");
  }, [setFocus]);

  const onSubmit = (values: ResetPasswordFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setBanner(null);
    setResendNotice(null);
    reset.mutate(
      { email, ...values },
      {
        onSettled: () => {
          submitting.current = false;
        },
        onSuccess: () => {
          // Không tự đăng nhập (Q3): về /login, điền sẵn email, báo đã đổi
          setAuthFlash({ email, notice: RESET_DONE_NOTICE });
          router.replace("/login");
        },
        onError: (error) => {
          const result = toFormError(error, { fields: FIELDS, messages: RESET_ERROR_MESSAGES });
          result.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
          setBanner(result.banner);
          // Mã sai / hết hạn: xoá ô mã, giữ hai ô mật khẩu, focus ô mã
          if (isApiError(error) && error.code === "INVALID_RESET_CODE") {
            form.resetField("code");
            form.setFocus("code");
          }
        },
      },
    );
  };

  const onResend = () => {
    if (resending.current || countdown.active) return;
    resending.current = true;
    setBanner(null);
    setResendNotice(null);
    resend.mutate(email, {
      onSettled: () => {
        resending.current = false;
      },
      onSuccess: () => {
        countdown.start();
        setResendNotice("Đã gửi lại mã nếu email đã đăng ký");
      },
      onError: (error) => {
        setBanner(toFormError(error, { fields: [], messages: FORGOT_ERROR_MESSAGES }).banner);
      },
    });
  };

  // Sau khi đặt lại thành công vẫn khoá nút cho tới khi chuyển trang xong.
  const busy = reset.isPending || reset.isSuccess;
  const resendBusy = resend.isPending;

  return (
    <form
      method="post"
      noValidate
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-6"
    >
      {banner && <FormAlert message={banner} />}
      {resendNotice && <FormNotice message={resendNotice} />}
      <p className="text-sm text-muted-foreground">
        Nếu email này đã đăng ký tài khoản, chúng tôi đã gửi mã xác nhận gồm 6 chữ số. Mã có hiệu
        lực trong 10 phút.
      </p>
      <FieldGroup className="gap-5">
        <OtpField
          id="reset-code"
          label="Mã xác nhận"
          error={errors.code}
          registration={form.register("code")}
        />
        <PasswordField
          id="reset-new-password"
          label="Mật khẩu mới"
          autoComplete="new-password"
          strengthOf={newPassword}
          description="Ít nhất 8 ký tự, gồm cả chữ và số."
          error={errors.newPassword}
          registration={form.register("newPassword")}
        />
        <PasswordField
          id="reset-confirm-password"
          label="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          error={errors.confirmPassword}
          registration={form.register("confirmPassword")}
        />
      </FieldGroup>
      <p className="text-sm text-muted-foreground">
        Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị và thu hồi token ứng dụng AI.
      </p>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className={TOUCH_TARGET}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang gửi…" : "Đặt lại mật khẩu"}
      </Button>
      <div className="flex flex-col items-center gap-1 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={countdown.active || resendBusy || busy}
          aria-busy={resendBusy}
          onClick={onResend}
          className={cn(TOUCH_TARGET, "w-full sm:w-auto")}
        >
          {resendBusy && <Loader2 className="animate-spin" aria-hidden="true" />}
          {resendBusy
            ? "Đang gửi…"
            : countdown.active
              ? `Gửi lại mã sau ${countdown.remaining} giây`
              : "Gửi lại mã"}
        </Button>
        <button
          type="button"
          onClick={onChangeEmail}
          disabled={busy}
          className={cn(
            "focus-ring inline-flex items-center rounded px-1 font-medium text-primary underline-offset-4 hover:underline",
            TOUCH_MIN,
          )}
        >
          Đổi email
        </button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Chưa thấy email? Hãy kiểm tra cả thư mục spam. Mã gửi tới {email}.
      </p>
    </form>
  );
}

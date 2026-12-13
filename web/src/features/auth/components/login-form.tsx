"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { isApiError } from "@/lib/api";
import { safeNext } from "@/lib/roles";
import { loginSchema, type LoginFormValues, type LoginInput } from "@/lib/validation/auth";
import { LOGIN_ERROR_MESSAGES, toFormError } from "../errors";
import { useLogin } from "../hooks";
import { FormAlert } from "@/components/form/form-alert";
import { clearAuthFlash, peekAuthFlash, setAuthFlash } from "../auth-flash";
import { authLink } from "./auth-link";
import { FormNotice } from "./form-notice";
import { PasswordField } from "@/components/form/password-field";
import { TextField } from "@/components/form/text-field";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

const FIELDS = ["email", "password"] as const;

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const login = useLogin();
  const [banner, setBanner] = useState<string | null>(null);
  // Sau khi đặt lại mật khẩu (forgot-password-otp AC-02.1): thông báo + email điền sẵn, chỉ có khi
  // điều hướng phía client (bộ nhớ module, không URL / storage); đọc một lần rồi xoá.
  const [flash] = useState(peekAuthFlash);
  useEffect(() => clearAuthFlash(), []);

  const form = useForm<LoginFormValues, unknown, LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: flash.email ?? "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = (values: LoginInput) => {
    if (login.isPending) return;
    setBanner(null);
    login.mutate(values, {
      onSuccess: (user) => router.replace(safeNext(next, user.role)),
      onError: (error) => {
        const result = toFormError(error, { fields: FIELDS, messages: LOGIN_ERROR_MESSAGES });
        result.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
        setBanner(result.banner);
        // Sai email / mật khẩu: xoá ô mật khẩu, giữ email (AC-02.4)
        if (isApiError(error) && error.code === "INVALID_CREDENTIALS") {
          form.resetField("password");
          form.setFocus("password");
        }
      },
    });
  };

  // Sau khi đăng nhập thành công vẫn khoá nút cho tới khi chuyển trang xong.
  const busy = login.isPending || login.isSuccess;

  return (
    // method="post": khi JS chưa chạy (đang tải, lỗi hydrate) trình duyệt gửi form theo kiểu HTML
    // thuần; mặc định GET sẽ gắn email, mật khẩu lên URL (lịch sử, log). POST về chính trang này chỉ
    // render lại form (Next bỏ qua body), không lộ mật khẩu. Có JS thì handleSubmit chặn gửi mặc định.
    <form
      method="post"
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      {flash.notice && <FormNotice message={flash.notice} />}
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="login-email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          error={errors.email}
          registration={form.register("email")}
        />
        <PasswordField
          id="login-password"
          label="Mật khẩu"
          autoComplete="current-password"
          error={errors.password}
          registration={form.register("password")}
        />
        <div className="-mt-3 flex justify-end">
          <Link
            href="/forgot-password"
            // Email đang gõ đi sang trang quên mật khẩu qua bộ nhớ (không lên URL, BR-15)
            onClick={() => setAuthFlash({ email: form.getValues("email").trim() })}
            className={cn(
              "inline-flex items-center px-1 text-sm font-medium text-primary underline-offset-4 hover:underline",
              TOUCH_MIN,
            )}
          >
            Quên mật khẩu?
          </Link>
        </div>
      </FieldGroup>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className={TOUCH_TARGET}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang đăng nhập..." : "Đăng nhập"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Chưa có tài khoản?{" "}
        <Link
          href={authLink("/register", next)}
          className={cn(
            // Vùng bấm 44px trên điện thoại mà vẫn nằm trong câu: inline-flex + chiều cao tối thiểu
            "inline-flex items-center px-1 align-middle font-medium text-primary underline-offset-4 hover:underline",
            TOUCH_MIN,
          )}
        >
          Đăng ký
        </Link>
      </p>
    </form>
  );
}

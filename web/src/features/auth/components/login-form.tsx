"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api";
import { safeNext } from "@/lib/roles";
import { loginSchema, type LoginFormValues, type LoginInput } from "@/lib/validation/auth";
import { LOGIN_ERROR_MESSAGES, toFormError } from "../errors";
import { useLogin } from "../hooks";
import { FormAlert } from "./form-alert";
import { authLink } from "./auth-link";

const FIELDS = ["email", "password"] as const;

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const login = useLogin();
  const [banner, setBanner] = useState<string | null>(null);

  const form = useForm<LoginFormValues, unknown, LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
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
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="login-email">Email</FieldLabel>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...form.register("email")}
          />
          <FieldError id="login-email-error" errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="login-password">Mật khẩu</FieldLabel>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "login-password-error" : undefined}
            {...form.register("password")}
          />
          <FieldError id="login-password-error" errors={[errors.password]} />
        </Field>
      </FieldGroup>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang đăng nhập..." : "Đăng nhập"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Chưa có tài khoản?{" "}
        <Link
          href={authLink("/register", next)}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Đăng ký
        </Link>
      </p>
    </form>
  );
}

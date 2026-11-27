"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { LEGAL_PAGES } from "@/features/legal/pages";
import { safeNext } from "@/lib/roles";
import { registerSchema, type RegisterFormValues, type RegisterInput } from "@/lib/validation/auth";
import { REGISTER_ERROR_MESSAGES, toFormError } from "../errors";
import { useRegister } from "../hooks";
import { authLink } from "./auth-link";
import { FormAlert } from "@/components/form/form-alert";
import { PasswordField } from "@/components/form/password-field";
import { TextField } from "@/components/form/text-field";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";

const FIELDS = ["name", "email", "password", "confirmPassword", "phone"] as const;

export function RegisterForm({ next }: { next: string | null }) {
  const router = useRouter();
  const registerUser = useRegister();
  const [banner, setBanner] = useState<string | null>(null);

  const form = useForm<RegisterFormValues, unknown, RegisterInput>({
    // Ô SĐT của schema nhận `unknown` (để chuẩn hoá null / chuỗi rỗng giống API) nên kiểu đầu vào
    // của resolver rộng hơn giá trị form (luôn là chuỗi); ép kiểu ở đây là an toàn.
    resolver: zodResolver(registerSchema) as Resolver<RegisterFormValues, unknown, RegisterInput>,
    defaultValues: { name: "", email: "", password: "", confirmPassword: "", phone: "" },
  });
  const { errors } = form.formState;
  const password = useWatch({ control: form.control, name: "password" });

  const onSubmit = (values: RegisterInput) => {
    // Chống bấm 2 lần (AC-01.6): nút đã khoá, chặn thêm ở đây phòng Enter liên tiếp.
    if (registerUser.isPending) return;
    setBanner(null);
    registerUser.mutate(values, {
      onSuccess: (user) => {
        toast.success("Đã đăng ký tài khoản");
        router.replace(safeNext(next, user.role));
      },
      onError: (error) => {
        const result = toFormError(error, {
          fields: FIELDS,
          messages: REGISTER_ERROR_MESSAGES,
          fieldCodes: { EMAIL_TAKEN: "email" },
        });
        result.fieldErrors.forEach(({ field, message }) =>
          form.setError(field, { message }, { shouldFocus: true }),
        );
        setBanner(result.banner);
      },
    });
  };

  const busy = registerUser.isPending || registerUser.isSuccess;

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
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="register-name"
          label="Họ tên"
          autoComplete="name"
          error={errors.name}
          registration={form.register("name")}
        />
        <TextField
          id="register-email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          error={errors.email}
          registration={form.register("email")}
        />
        <PasswordField
          id="register-password"
          label="Mật khẩu"
          autoComplete="new-password"
          strengthOf={password}
          description="Ít nhất 8 ký tự, gồm cả chữ và số."
          error={errors.password}
          registration={form.register("password")}
        />
        <PasswordField
          id="register-confirmPassword"
          label="Nhập lại mật khẩu"
          autoComplete="new-password"
          error={errors.confirmPassword}
          registration={form.register("confirmPassword")}
        />
        <TextField
          id="register-phone"
          label="Số điện thoại (không bắt buộc)"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          error={errors.phone}
          registration={form.register("phone")}
        />
      </FieldGroup>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className={TOUCH_TARGET}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang đăng ký..." : "Đăng ký"}
      </Button>
      <p className="text-center text-xs leading-5 text-muted-foreground">
        Khi đăng ký, bạn đồng ý với{" "}
        <Link
          href={LEGAL_PAGES.terms.href}
          className="text-foreground underline underline-offset-4"
        >
          Điều khoản sử dụng
        </Link>{" "}
        và{" "}
        <Link
          href={LEGAL_PAGES.privacy.href}
          className="text-foreground underline underline-offset-4"
        >
          Chính sách bảo mật
        </Link>
        .
      </p>
      <p className="text-center text-sm text-muted-foreground">
        Đã có tài khoản?{" "}
        <Link
          href={authLink("/login", next)}
          className={cn(
            // Vùng bấm 44px trên điện thoại mà vẫn nằm trong câu: inline-flex + chiều cao tối thiểu
            "inline-flex items-center px-1 align-middle font-medium text-primary underline-offset-4 hover:underline",
            TOUCH_MIN,
          )}
        >
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}

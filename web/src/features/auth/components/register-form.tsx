"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import {
  useForm,
  type FieldErrors,
  type Resolver,
  type UseFormRegisterReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { safeNext } from "@/lib/roles";
import { registerSchema, type RegisterFormValues, type RegisterInput } from "@/lib/validation/auth";
import { REGISTER_ERROR_MESSAGES, toFormError } from "../errors";
import { useRegister } from "../hooks";
import { authLink } from "./auth-link";
import { FormAlert } from "./form-alert";

const FIELDS = ["name", "email", "password", "confirmPassword", "phone"] as const;
type FieldName = (typeof FIELDS)[number];

type TextFieldProps = {
  name: FieldName;
  label: string;
  description?: string;
  errors: FieldErrors<RegisterFormValues>;
  registration: UseFormRegisterReturn<FieldName>;
} & Pick<ComponentProps<"input">, "type" | "autoComplete" | "inputMode">;

function TextField({ name, label, description, errors, registration, ...input }: TextFieldProps) {
  const id = `register-${name}`;
  const error = errors[name];
  const describedBy = [description && `${id}-desc`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
        {...input}
        {...registration}
      />
      {description && <FieldDescription id={`${id}-desc`}>{description}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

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

  const onSubmit = (values: RegisterInput) => {
    // Chống bấm 2 lần (AC-01.6): nút đã khoá, chặn thêm ở đây phòng Enter liên tiếp.
    if (registerUser.isPending) return;
    setBanner(null);
    registerUser.mutate(values, {
      onSuccess: (user) => {
        toast.success("Đăng ký thành công");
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
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          name="name"
          label="Họ tên"
          autoComplete="name"
          errors={errors}
          registration={form.register("name")}
        />
        <TextField
          name="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          errors={errors}
          registration={form.register("email")}
        />
        <TextField
          name="password"
          label="Mật khẩu"
          type="password"
          autoComplete="new-password"
          description="Ít nhất 8 ký tự, gồm cả chữ và số."
          errors={errors}
          registration={form.register("password")}
        />
        <TextField
          name="confirmPassword"
          label="Nhập lại mật khẩu"
          type="password"
          autoComplete="new-password"
          errors={errors}
          registration={form.register("confirmPassword")}
        />
        <TextField
          name="phone"
          label="Số điện thoại (không bắt buộc)"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          errors={errors}
          registration={form.register("phone")}
        />
      </FieldGroup>
      <Button type="submit" size="lg" disabled={busy} aria-busy={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {busy ? "Đang đăng ký..." : "Đăng ký"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Đã có tài khoản?{" "}
        <Link
          href={authLink("/login", next)}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}

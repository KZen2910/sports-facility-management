"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { accountLoginUrl } from "../login-url";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Loader2, RotateCcw } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormAlert } from "@/components/form/form-alert";
import { PasswordField } from "@/components/form/password-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useHydrated } from "@/hooks/use-hydrated";
import { isApiError } from "@/lib/api";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
  type ChangePasswordInput,
} from "@/lib/validation/account";
import { useChangePassword } from "../api";
import { SESSIONS_KEY } from "../sessions/sessions-api";
import { DEMO_ACCOUNT_READONLY, PASSWORD_ERROR_MESSAGES, accountFormOutcome } from "../errors";

// Form "Đổi mật khẩu" (design my-account 4.2, US-05). 204 → xoá 3 ô + toast (API đã đặt cookie mới,
// phiên này vẫn đăng nhập). 422 sai mật khẩu hiện tại → lỗi dưới ô đó + xoá trắng ô đó. 409 đổi song
// song ở nơi khác [Q-QA-02] → khối báo + nút "Tải lại trang", KHÔNG đăng xuất. 429 → khối báo 15 phút.
// 401 → /login?next=<tab đang mở>. 403 DEMO_ACCOUNT_READONLY → khối báo, xoá 3 ô (gửi lại cũng không
// được, không để mật khẩu nằm lại trong ô), không đăng xuất. Nút khoá cho tới khi hydrate
// (review L2).

const FIELDS = ["currentPassword", "newPassword", "confirmPassword"] as const;
const EMPTY: ChangePasswordFormValues = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

type Banner = { message: string; conflict: boolean };

export function ChangePasswordForm() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const change = useChangePassword();
  const hydrated = useHydrated();
  const [banner, setBanner] = useState<Banner | null>(null);

  const form = useForm<ChangePasswordFormValues, unknown, ChangePasswordInput>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: EMPTY,
  });
  const { errors } = form.formState;
  const newPassword = useWatch({ control: form.control, name: "newPassword" });

  const onSubmit = (values: ChangePasswordInput) => {
    if (change.isPending) return;
    setBanner(null);
    change.mutate(values, {
      onSuccess: () => {
        form.reset(EMPTY);
        toast.success("Đã đổi mật khẩu");
        // Các phiên khác đã bị thu hồi: danh sách phiên cũ không còn đúng
        void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
      },
      onError: (error) => {
        const outcome = accountFormOutcome(error, {
          fields: FIELDS,
          messages: PASSWORD_ERROR_MESSAGES,
          fieldCodes: { INVALID_CURRENT_PASSWORD: "currentPassword" },
        });
        if (outcome.kind === "login") {
          router.push(accountLoginUrl(pathname));
          return;
        }
        // Mật khẩu vừa gõ không còn đúng sau khi nơi khác đã đổi / tài khoản demo không đổi được:
        // xoá cả 3 ô
        const demo = isApiError(error) && error.code === DEMO_ACCOUNT_READONLY;
        if (outcome.conflict || demo) form.reset(EMPTY);
        for (const { field, message } of outcome.fieldErrors) {
          // Sai mật khẩu hiện tại: xoá trắng ô đó (giữ 2 ô kia), rồi mới gắn lỗi (resetField xoá lỗi)
          if (field === "currentPassword") form.resetField("currentPassword");
          form.setError(field, { message }, { shouldFocus: true });
        }
        setBanner(outcome.banner ? { message: outcome.banner, conflict: outcome.conflict } : null);
      },
    });
  };

  const pending = change.isPending;

  return (
    <form
      method="post"
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      {banner &&
        (banner.conflict ? (
          <ConflictAlert message={banner.message} />
        ) : (
          <FormAlert message={banner.message} />
        ))}
      <p className="text-sm text-muted-foreground">
        Đổi mật khẩu sẽ thu hồi mọi token MCP. Các thiết bị khác sẽ bị đăng xuất.
      </p>
      <FieldGroup className="gap-5">
        <PasswordField
          id="password-current"
          label="Mật khẩu hiện tại"
          autoComplete="current-password"
          error={errors.currentPassword}
          registration={form.register("currentPassword")}
        />
        <div className="-mt-3 flex justify-end">
          <Link
            href="/forgot-password"
            className={`inline-flex items-center px-1 text-sm font-medium text-primary underline-offset-4 hover:underline ${TOUCH_MIN}`}
          >
            Quên mật khẩu hiện tại?
          </Link>
        </div>
        <PasswordField
          id="password-new"
          label="Mật khẩu mới"
          autoComplete="new-password"
          strengthOf={newPassword}
          description="Ít nhất 8 ký tự, gồm cả chữ và số; khác mật khẩu hiện tại."
          error={errors.newPassword}
          registration={form.register("newPassword")}
        />
        <PasswordField
          id="password-confirm"
          label="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          error={errors.confirmPassword}
          registration={form.register("confirmPassword")}
        />
      </FieldGroup>
      <Button
        type="submit"
        disabled={!hydrated || pending}
        aria-busy={pending}
        className={`${TOUCH_TARGET} sm:self-start`}
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {pending ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
      </Button>
    </form>
  );
}

/** 409 PASSWORD_CHANGE_CONFLICT: câu báo + nút tải lại trang (cookie hiện có vẫn dùng được). */
function ConflictAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-3 text-sm text-destructive"
    >
      <p className="flex items-start gap-2">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        className={`${TOUCH_TARGET} self-start bg-background`}
        onClick={() => window.location.reload()}
      >
        <RotateCcw aria-hidden="true" />
        Tải lại trang
      </Button>
    </div>
  );
}

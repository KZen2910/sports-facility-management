"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { CurrentUser } from "@/features/auth/types";
import { useHydrated } from "@/hooks/use-hydrated";
import { formatVnDateInput, maskVnDateInput } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  profileFormSchema,
  type ProfileFormValues,
  type ProfileInput,
} from "@/lib/validation/account";
import { useUpdateProfile } from "../api";
import { PROFILE_ERROR_MESSAGES, accountFormOutcome } from "../errors";
import { GENDER_OPTIONS } from "../gender";
import { accountLoginUrl } from "../login-url";
import { useProfileMediaStatus } from "../media-api";
import { useUnsavedGuard } from "../use-unsaved-guard";

// Form "Thông tin cá nhân" (design my-account 4.2, US-04; account-tabs: ngày sinh, giới tính). Email chỉ đọc, không hiện vai trò (BR-03), không
// phải ô khoá màu xám. Nút "Lưu" khoá khi chưa sửa gì (sửa rồi sửa lại như cũ cũng khoá), đang gửi, hoặc JS
// chưa hydrate (review L2: bấm sớm sẽ gửi form HTML thuần; method="post" để dữ liệu không lên URL).
// 403 DEMO_ACCOUNT_READONLY → khối báo, giữ nguyên dữ liệu đang nhập, không đăng xuất.

const FIELDS = ["name", "phone", "birthDate", "gender"] as const;

const toValues = (
  user: Pick<CurrentUser, "name" | "phone" | "birthDate" | "gender">,
): ProfileFormValues => ({
  name: user.name,
  phone: user.phone ?? "",
  birthDate: formatVnDateInput(user.birthDate),
  gender: user.gender ?? "",
});

export function ProfileForm({ user }: { user: CurrentUser }) {
  const router = useRouter();
  const pathname = usePathname();
  const mediaStatus = useProfileMediaStatus();
  const demo = mediaStatus.data?.reason === "DEMO_READONLY";
  const update = useUpdateProfile();
  const hydrated = useHydrated();
  const [banner, setBanner] = useState<string | null>(null);

  const form = useForm<ProfileFormValues, unknown, ProfileInput>({
    // phone dùng z.preprocess nên kiểu đầu vào của resolver là unknown, rộng hơn giá trị form (luôn
    // là chuỗi): ép kiểu ở đây là an toàn (giống register-form). Bỏ ép kiểu cần đổi phoneSchema sang
    // đầu vào string, làm lệch parity với API ở ca phone: null (review gợi ý 8: giữ lại).
    resolver: zodResolver(profileFormSchema) as Resolver<ProfileFormValues, unknown, ProfileInput>,
    defaultValues: toValues(user),
  });
  const { errors, isDirty } = form.formState;
  useUnsavedGuard(isDirty);

  const onSubmit = (values: ProfileInput) => {
    if (update.isPending) return;
    setBanner(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        // Giá trị mới (số đã chuẩn hoá) thành mốc so sánh: nút Lưu khoá lại
        form.reset(toValues(saved));
        toast.success("Đã lưu thông tin");
      },
      onError: (error) => {
        const outcome = accountFormOutcome(error, {
          fields: FIELDS,
          messages: PROFILE_ERROR_MESSAGES,
        });
        if (outcome.kind === "login") {
          router.push(accountLoginUrl(pathname));
          return;
        }
        outcome.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
        setBanner(outcome.banner);
      },
    });
  };

  const pending = update.isPending;

  return (
    <form
      method="post"
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
    >
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="profile-name"
          label="Họ tên"
          autoComplete="name"
          // Có sẵn trong HTML từ server: ô không trống trong lúc chờ JS (RHF điền sau khi hydrate)
          defaultValue={user.name}
          error={errors.name}
          registration={form.register("name")}
        />
        <TextField
          id="profile-phone"
          label="Số điện thoại (không bắt buộc)"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          defaultValue={user.phone ?? ""}
          description="10 chữ số, bắt đầu bằng 0. Để trống nếu không muốn lưu số."
          error={errors.phone}
          registration={form.register("phone")}
        />
        <Controller
          control={form.control}
          name="birthDate"
          render={({ field }) => (
            <Field data-invalid={!!errors.birthDate}>
              <FieldLabel htmlFor="profile-birth-date">Ngày sinh (không bắt buộc)</FieldLabel>
              <Input
                id="profile-birth-date"
                className={TOUCH_TARGET}
                inputMode="numeric"
                autoComplete="bday"
                placeholder="dd/mm/yyyy"
                maxLength={10}
                aria-invalid={!!errors.birthDate}
                aria-describedby={errors.birthDate ? "profile-birth-date-error" : undefined}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                value={field.value}
                onChange={(event) => field.onChange(maskVnDateInput(event.target.value))}
              />
              <FieldError id="profile-birth-date-error" errors={[errors.birthDate]} />
            </Field>
          )}
        />
        <Field data-invalid={!!errors.gender}>
          <FieldLabel htmlFor="profile-gender">Giới tính (không bắt buộc)</FieldLabel>
          <select
            id="profile-gender"
            aria-invalid={!!errors.gender}
            className={cn(
              "w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
              TOUCH_TARGET,
            )}
            {...form.register("gender")}
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldError id="profile-gender-error" errors={[errors.gender]} />
        </Field>
      </FieldGroup>
      <div className="flex flex-col gap-1 text-sm">
        <span className="text-foreground/75">Email (không đổi được)</span>
        <p className="font-medium break-words">{user.email}</p>
      </div>
      {demo && (
        <p
          role="status"
          className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          Tài khoản demo chỉ xem
        </p>
      )}
      <Button
        type="submit"
        disabled={!hydrated || !isDirty || pending || demo}
        aria-busy={pending}
        className={`${TOUCH_TARGET} sm:self-start`}
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {pending ? "Đang lưu…" : "Lưu"}
      </Button>
    </form>
  );
}

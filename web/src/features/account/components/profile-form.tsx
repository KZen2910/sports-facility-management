"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import type { CurrentUser } from "@/features/auth/types";
import { useHydrated } from "@/hooks/use-hydrated";
import { ROLE_LABEL } from "@/lib/roles";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  profileFormSchema,
  type ProfileFormValues,
  type ProfileInput,
} from "@/lib/validation/account";
import { useUpdateProfile } from "../api";
import { PROFILE_ERROR_MESSAGES, accountFormOutcome } from "../errors";

// Form "Thông tin cá nhân" (design my-account 4.2, US-04). Email và vai trò chỉ hiển thị (dl), không
// phải ô khoá. Nút "Lưu" khoá khi chưa sửa gì (sửa rồi sửa lại như cũ cũng khoá), đang gửi, hoặc JS
// chưa hydrate (review L2: bấm sớm sẽ gửi form HTML thuần; method="post" để dữ liệu không lên URL).
// 403 DEMO_ACCOUNT_READONLY → khối báo, giữ nguyên dữ liệu đang nhập, không đăng xuất.

const FIELDS = ["name", "phone"] as const;

const toValues = (user: Pick<CurrentUser, "name" | "phone">): ProfileFormValues => ({
  name: user.name,
  phone: user.phone ?? "",
});

export function ProfileForm({ user }: { user: CurrentUser }) {
  const router = useRouter();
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

  const onSubmit = (values: ProfileInput) => {
    if (update.isPending) return;
    setBanner(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        // Giá trị mới (số đã chuẩn hoá) thành mốc so sánh: nút Lưu khoá lại
        form.reset(toValues(saved));
        toast.success("Đã cập nhật thông tin");
      },
      onError: (error) => {
        const outcome = accountFormOutcome(error, {
          fields: FIELDS,
          messages: PROFILE_ERROR_MESSAGES,
        });
        if (outcome.kind === "login") {
          router.push(`/login?next=${encodeURIComponent("/account")}`);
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
      </FieldGroup>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-foreground/75">Email</dt>
        <dd className="mb-2 font-medium break-words sm:mb-0">{user.email}</dd>
        <dt className="text-foreground/75">Vai trò</dt>
        <dd className="font-medium">{ROLE_LABEL[user.role]}</dd>
      </dl>
      <Button
        type="submit"
        disabled={!hydrated || !isDirty || pending}
        aria-busy={pending}
        className={`${TOUCH_TARGET} sm:self-start`}
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {pending ? "Đang lưu…" : "Lưu"}
      </Button>
    </form>
  );
}

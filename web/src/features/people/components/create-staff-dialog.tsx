"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldError as FormFieldError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toFormError } from "@/lib/form-errors";
import { TOUCH_TARGET } from "@/lib/touch";
import {
  createStaffFormSchema,
  type CreateStaffFormValues,
  type CreateStaffInput,
} from "@/lib/validation/people";
import type { useCreateStaff } from "../api";
import { PEOPLE_ERROR_MESSAGES, actionErrorOutcome, loginHref } from "../errors";
import {
  VenueCheckboxList,
  VenueOptionsState,
  selectableVenues,
  useVenueOptions,
} from "./venue-checkbox-list";

// Hộp "Thêm nhân viên" (people design 4.1, US-02): React Hook Form + Zod (cùng câu với API, test
// parity TC-132), lỗi dưới từng ô; EMAIL_TAKEN gắn vào ô email; lỗi khác hiện trong hộp, dữ liệu đã
// nhập giữ nguyên. Chống gửi 2 lần: cờ đặt ĐỒNG BỘ trước khi gọi API + nút khoá khi đang gửi.
// Thành công → đóng hộp; nơi gọi mở hộp "Mật khẩu tạm" từ kết quả của mutation.

const FIELDS = ["name", "email", "phone", "venueIds"] as const;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Mutation do trang giữ (kết quả có mật khẩu tạm cần sống lâu hơn hộp này). */
  create: ReturnType<typeof useCreateStaff>;
};

export function CreateStaffDialog({ open, onOpenChange, create }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => !create.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
        {open && <CreateStaffForm create={create} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateStaffForm({ create, onDone }: { create: Props["create"]; onDone: () => void }) {
  const router = useRouter();
  const venues = useVenueOptions();
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);

  const form = useForm<CreateStaffFormValues, unknown, CreateStaffInput>({
    resolver: zodResolver(createStaffFormSchema),
    defaultValues: { name: "", email: "", phone: "", venueIds: [] },
  });
  const { errors } = form.formState;

  const onError = (error: unknown) => {
    lockRef.current = false;
    const outcome = actionErrorOutcome(error);
    if (outcome.kind === "login") {
      router.push(loginHref());
      return;
    }
    if (outcome.kind === "forbidden") {
      onDone();
      router.refresh();
      return;
    }
    const result = toFormError(error, {
      fields: FIELDS,
      messages: PEOPLE_ERROR_MESSAGES,
      fieldCodes: { EMAIL_TAKEN: "email" },
    });
    result.fieldErrors.forEach(({ field, message }, i) =>
      form.setError(field, { message }, { shouldFocus: i === 0 }),
    );
    setBanner(result.banner);
  };

  const onSubmit = (input: CreateStaffInput) => {
    if (lockRef.current || create.isPending) return;
    lockRef.current = true;
    setBanner(null);
    create.mutate(input, {
      onSuccess: () => {
        lockRef.current = false;
        onDone();
      },
      onError,
    });
  };

  const pending = create.isPending;
  // Ô SĐT nhận giá trị chưa chuẩn hoá (preprocess) nên RHF suy ra kiểu lỗi lồng; chỉ cần câu
  const phoneMessage = errors.phone?.message;
  const phoneError: FormFieldError | undefined =
    typeof phoneMessage === "string" ? { type: "validate", message: phoneMessage } : undefined;
  const venueError = errors.venueIds?.message ?? errors.venueIds?.root?.message;
  const options = selectableVenues(venues.data?.data ?? []);

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Thêm nhân viên</DialogTitle>
        <DialogDescription>
          Hệ thống tạo mật khẩu tạm và hiện một lần sau khi tạo.
        </DialogDescription>
      </DialogHeader>
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="staff-name"
          label="Họ tên"
          autoComplete="off"
          error={errors.name}
          registration={form.register("name")}
        />
        <TextField
          id="staff-email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="off"
          error={errors.email}
          registration={form.register("email")}
        />
        <TextField
          id="staff-phone"
          label="Số điện thoại (không bắt buộc)"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          error={phoneError}
          registration={form.register("phone")}
        />
        {venues.data ? (
          <Controller
            control={form.control}
            name="venueIds"
            render={({ field }) => (
              <div className="flex flex-col gap-2">
                <VenueCheckboxList
                  idPrefix="staff-venue"
                  legend="Cụm sân được gán"
                  venues={options}
                  selected={field.value}
                  onChange={field.onChange}
                  disabled={pending}
                  describedBy={venueError ? "staff-venues-error" : undefined}
                />
                {venueError && <FieldError id="staff-venues-error">{venueError}</FieldError>}
              </div>
            )}
          />
        ) : (
          <VenueOptionsState query={venues} />
        )}
      </FieldGroup>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          disabled={pending}
          onClick={onDone}
        >
          Huỷ
        </Button>
        <Button type="submit" className={TOUCH_TARGET} disabled={pending} aria-busy={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? "Đang tạo…" : "Tạo"}
        </Button>
      </DialogFooter>
    </form>
  );
}

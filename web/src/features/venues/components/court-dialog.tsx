"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormAlert } from "@/components/form/form-alert";
import { SelectField, type SelectOption } from "@/components/form/select-field";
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
import { FieldGroup } from "@/components/ui/field";
import { getErrorMessage } from "@/lib/error-messages";
import { toFormError } from "@/lib/form-errors";
import { courtFormSchema, type CourtFormValues, type CourtInput } from "@/lib/validation/venues";
import { useCreateCourt, useSports, useUpdateCourt } from "../api";
import { COURT_ERROR_MESSAGES, COURT_FIELD_CODES, SPORT_ERROR_MESSAGES } from "../errors";
import type { CourtItem, SportItem } from "../types";
import { courtNote } from "../court-note";
import { TOUCH_BUTTON } from "./shared";

const FIELDS = ["name", "sportId"] as const;

type CourtDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  venueId: number;
  /** Có sân con → sửa; không có → thêm sân con. */
  court?: CourtItem;
};

/** Hộp thoại thêm / sửa sân con (US-05). Ô môn chỉ liệt kê môn đang hoạt động (AC-05.4). */
export function CourtDialog({ open, onOpenChange, venueId, court }: CourtDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        {open && (
          <CourtForm
            key={court?.id ?? "new"}
            venueId={venueId}
            court={court}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Môn chọn được: môn đang hoạt động; khi sửa thì giữ cả môn hiện tại dù đang ngừng (chỉ để hiển thị). */
function sportOptions(sports: SportItem[], current?: CourtItem["sport"]): SelectOption[] {
  const options: SelectOption[] = sports
    .filter((s) => s.isActive)
    .map((s) => ({ value: String(s.id), label: s.name }));
  if (current && !current.isActive) {
    options.push({
      value: String(current.id),
      label: `${current.name} (đang ngừng)`,
      disabled: true,
    });
  }
  return options;
}

function CourtForm({
  venueId,
  court,
  onDone,
}: {
  venueId: number;
  court?: CourtItem;
  onDone: () => void;
}) {
  const sports = useSports();
  const create = useCreateCourt(venueId);
  const update = useUpdateCourt(venueId);
  const mutation = court ? update : create;
  const [banner, setBanner] = useState<string | null>(null);

  const form = useForm<CourtFormValues, unknown, CourtInput>({
    resolver: zodResolver(courtFormSchema),
    defaultValues: { name: court?.name ?? "", sportId: court ? String(court.sport.id) : "" },
  });
  const { errors } = form.formState;

  // Sân con đã có đơn chưa huỷ: không đổi được môn (BR-11, Q7)
  const sportLocked = !!court?.hasBookings;

  const onError = (error: unknown) => {
    const result = toFormError(error, {
      fields: FIELDS,
      messages: COURT_ERROR_MESSAGES,
      fieldCodes: COURT_FIELD_CODES,
    });
    result.fieldErrors.forEach(({ field, message }, i) =>
      form.setError(field, { message }, { shouldFocus: i === 0 && field === "name" }),
    );
    setBanner(result.banner);
  };

  const onSaved = (saved: CourtItem, message: string) => {
    const note = courtNote(saved);
    if (note) toast.success(message, { description: note });
    else toast.success(message);
    onDone();
  };

  const onSubmit = (input: CourtInput) => {
    if (mutation.isPending) return;
    setBanner(null);
    if (court) {
      update.mutate(
        { id: court.id, input },
        { onSuccess: (saved) => onSaved(saved, `Đã lưu ${saved.name}`), onError },
      );
    } else {
      create.mutate(input, {
        onSuccess: (saved) => onSaved(saved, `Đã lưu ${saved.name}`),
        onError,
      });
    }
  };

  let sportDescription: ReactNode = undefined;
  if (sportLocked) {
    sportDescription =
      "Sân con đã có đơn đặt nên không đổi được môn. Muốn đổi môn, hãy tạo sân con mới.";
  } else if (sports.isError) {
    sportDescription = (
      <span className="flex flex-wrap items-center gap-2 text-destructive">
        {getErrorMessage(sports.error, SPORT_ERROR_MESSAGES)}
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => void sports.refetch()}
        >
          Thử lại
        </Button>
      </span>
    );
  } else if (sports.data && !sports.data.some((s) => s.isActive)) {
    sportDescription = (
      <>
        Chưa có môn nào đang hoạt động.{" "}
        <Link
          href="/admin/venues?tab=sports"
          className="text-primary underline-offset-4 hover:underline"
        >
          Thêm môn
        </Link>
      </>
    );
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{court ? "Sửa sân con" : "Thêm sân con"}</DialogTitle>
        <DialogDescription>
          {court ? "Đổi tên hoặc môn của sân con." : "Sân con mới ở trạng thái đang hoạt động."}
        </DialogDescription>
      </DialogHeader>
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="court-name"
          label="Tên sân con"
          autoComplete="off"
          description="Ví dụ: Sân 1, Sân pickleball A"
          error={errors.name}
          registration={form.register("name")}
        />
        <Controller
          control={form.control}
          name="sportId"
          render={({ field }) => (
            <SelectField
              id="court-sport"
              label="Môn"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              options={sportOptions(sports.data ?? [], court?.sport)}
              placeholder={sports.isPending ? "Đang tải danh sách môn..." : "Chọn môn"}
              disabled={sportLocked || sports.isPending || sports.isError}
              description={sportDescription}
              error={errors.sportId}
            />
          )}
        />
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onDone}>
          Huỷ
        </Button>
        <Button
          type="submit"
          className={TOUCH_BUTTON}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {mutation.isPending ? "Đang lưu..." : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}

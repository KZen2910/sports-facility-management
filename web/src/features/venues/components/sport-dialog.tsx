"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { toFormError } from "@/lib/form-errors";
import { sportSchema, type SportFormValues, type SportInput } from "@/lib/validation/venues";
import { useCreateSport, useUpdateSport } from "../api";
import { SPORT_ERROR_MESSAGES, SPORT_FIELD_CODES } from "../errors";
import type { SportItem } from "../types";
import { TOUCH_BUTTON } from "./shared";

const FIELDS = ["name"] as const;

type SportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Có môn → đổi tên; không có → thêm môn. */
  sport?: SportItem;
};

/** Hộp thoại thêm môn / đổi tên môn (US-06). Không có xoá (BR-07). */
export function SportDialog({ open, onOpenChange, sport }: SportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        {/* key: mở lại hộp thoại thì form mới, không giữ lỗi / chữ cũ */}
        {open && (
          <SportForm key={sport?.id ?? "new"} sport={sport} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SportForm({ sport, onDone }: { sport?: SportItem; onDone: () => void }) {
  const create = useCreateSport();
  const update = useUpdateSport();
  const mutation = sport ? update : create;
  const [banner, setBanner] = useState<string | null>(null);

  const form = useForm<SportFormValues, unknown, SportInput>({
    resolver: zodResolver(sportSchema),
    defaultValues: { name: sport?.name ?? "" },
  });
  const { errors } = form.formState;

  const onError = (error: unknown) => {
    const result = toFormError(error, {
      fields: FIELDS,
      messages: SPORT_ERROR_MESSAGES,
      fieldCodes: SPORT_FIELD_CODES,
    });
    result.fieldErrors.forEach(({ field, message }) =>
      form.setError(field, { message }, { shouldFocus: true }),
    );
    setBanner(result.banner);
  };

  const onSubmit = (input: SportInput) => {
    if (mutation.isPending) return;
    setBanner(null);
    if (sport) {
      update.mutate(
        { id: sport.id, input },
        {
          onSuccess: (saved) => {
            toast.success(`Đã đổi tên môn thành "${saved.name}"`);
            onDone();
          },
          onError,
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: (saved) => {
          toast.success(`Đã thêm môn "${saved.name}"`);
          onDone();
        },
        onError,
      });
    }
  };

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{sport ? "Đổi tên môn" : "Thêm môn"}</DialogTitle>
        <DialogDescription>
          {sport
            ? "Tên mới hiển thị ở mọi sân con thuộc môn này."
            : "Môn mới có thể chọn ngay khi thêm sân con."}
        </DialogDescription>
      </DialogHeader>
      {banner && <FormAlert message={banner} />}
      <TextField
        id="sport-name"
        label="Tên môn"
        autoComplete="off"
        error={errors.name}
        registration={form.register("name")}
      />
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

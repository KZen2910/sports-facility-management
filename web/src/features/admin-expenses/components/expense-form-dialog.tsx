"use client";

import { useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/components/form/form-alert";
import { MoneyField } from "@/components/form/money-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { VenueListItem } from "@/features/venues/types";
import { isApiError } from "@/lib/api";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategoryCode,
} from "@/lib/expense-category";
import { formatMonthKey } from "@/lib/format";
import { parseFieldErrors } from "@/lib/form-errors";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { collapseText } from "@/lib/validation/admin-bookings";
import {
  NOTE_MAX,
  allowedMonths,
  buildExpenseFormSchema,
  type ExpenseFormValues,
} from "@/lib/validation/expenses";
import { useCreateExpense, useUpdateExpense } from "../api";
import {
  VENUE_LIST_ERROR,
  expenseErrorMessage,
  isDemoReadonly,
  isStaleExpenseError,
} from "../errors";
import type { ExpenseItem } from "../types";
import { FULLSCREEN_DIALOG_NARROW } from "@/features/pricing/components/dialog-layout";

// Hộp thêm / sửa một khoản chi phí (design 4.4, AC-05.2..AC-05.6). RHF + Zod, câu lỗi parity với API.
// Dưới md mở toàn màn hình. Sửa: tháng và cụm bị khoá (TQ-5). Lỗi API: 400 → đặt vào từng ô; 409 / 404
// → toast rồi đóng (danh sách tự tải lại qua invalidate trong mutation); 403 demo → toast; còn lại
// (mạng, 5xx) → thông báo trong hộp + nút "Thử lại" (hộp vẫn mở, dữ liệu giữ nguyên).

const SELECT_CLASS = cn(
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm lg:h-9",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-60",
);

const FIELDS = ["month", "venueId", "category", "amount", "note"] as const;

export type ExpenseDialogTarget =
  | { kind: "create"; month: string; venueId: number | null }
  | { kind: "edit"; month: string; venueId: number; venueName: string; item: ExpenseItem };

type Props = {
  target: ExpenseDialogTarget | null;
  onClose: () => void;
  venues: readonly Pick<VenueListItem, "id" | "name" | "isActive">[];
  todayVn: string;
  /** Danh sách cụm không tải được: ô "Cụm sân" giải thích và có nút Thử lại. */
  venuesError?: boolean;
  onRetryVenues?: () => void;
};

export function ExpenseFormDialog({
  target,
  onClose,
  venues,
  todayVn,
  venuesError,
  onRetryVenues,
}: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn(FULLSCREEN_DIALOG_NARROW, "overflow-y-auto")}>
        {target && (
          <ExpenseForm
            key={target.kind === "edit" ? target.item.id : "new"}
            target={target}
            venues={venues}
            todayVn={todayVn}
            venuesError={venuesError}
            onRetryVenues={onRetryVenues}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExpenseForm({
  target,
  venues,
  todayVn,
  venuesError,
  onRetryVenues,
  onClose,
}: {
  target: ExpenseDialogTarget;
  venues: Props["venues"];
  todayVn: string;
  venuesError?: boolean;
  onRetryVenues?: () => void;
  onClose: () => void;
}) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const editing = target.kind === "edit";
  const create = useCreateExpense();
  const update = useUpdateExpense(editing ? target.item.id : 0);
  const [banner, setBanner] = useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(buildExpenseFormSchema(todayVn)),
    defaultValues: {
      month: target.month,
      venueId: target.venueId === null ? "" : String(target.venueId),
      category: editing ? target.item.category : "",
      amount: editing ? target.item.amount : "",
      note: editing ? (target.item.note ?? "") : "",
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { register, handleSubmit, control, setError, formState } = form;
  const errors = formState.errors;
  const note = useWatch({ control, name: "note" });
  const noteLength = collapseText(note ?? "").length;

  const submit = handleSubmit(async (values) => {
    setBanner(null);
    const cleanNote = collapseText(values.note);
    try {
      if (editing) {
        await update.mutateAsync({
          version: target.item.version,
          category: values.category as ExpenseCategoryCode,
          amount: values.amount,
          note: cleanNote,
        });
        toast.success("Đã lưu chi phí");
      } else {
        await create.mutateAsync({
          month: values.month,
          venueId: Number(values.venueId),
          category: values.category as ExpenseCategoryCode,
          amount: values.amount,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
        toast.success("Đã thêm chi phí");
      }
      onClose();
    } catch (error) {
      if (isApiError(error) && error.code === "BAD_REQUEST") {
        const fieldErrors = parseFieldErrors(error.details, FIELDS);
        if (fieldErrors.length > 0) {
          for (const e of fieldErrors) setError(e.field, { message: e.message });
          return;
        }
        setBanner(expenseErrorMessage(error));
        return;
      }
      if (isStaleExpenseError(error) || isDemoReadonly(error)) {
        toast.error(expenseErrorMessage(error));
        onClose();
        return;
      }
      setBanner(expenseErrorMessage(error));
    }
  });

  const monthOptions = allowedMonths(todayVn);
  const venueOptions = [...venues].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "vi"),
  );

  const select = (
    name: "month" | "venueId" | "category",
    label: string,
    options: readonly { value: string; label: string }[],
    disabled = false,
  ) => {
    const fieldError = errors[name];
    return (
      <Field data-invalid={!!fieldError}>
        <FieldLabel htmlFor={id(name)}>{label}</FieldLabel>
        <select
          id={id(name)}
          className={SELECT_CLASS}
          disabled={disabled || pending}
          aria-invalid={!!fieldError}
          aria-describedby={fieldError ? `${id(name)}-error` : undefined}
          {...register(name)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {name === "venueId" && venuesError && !editing && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
            <span>{VENUE_LIST_ERROR}, nên chưa chọn được cụm sân.</span>
            {onRetryVenues && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 lg:min-h-8"
                onClick={onRetryVenues}
              >
                Thử lại
              </Button>
            )}
          </div>
        )}
        {fieldError && <FieldError id={`${id(name)}-error`}>{fieldError.message}</FieldError>}
      </Field>
    );
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="text-lg font-semibold">
          {editing ? "Sửa chi phí" : "Thêm chi phí"}
        </DialogTitle>
        <DialogDescription>
          {editing
            ? `${target.venueName} · tháng ${formatMonthKey(target.month)}. Muốn đổi tháng hoặc cụm sân, hãy xoá rồi thêm lại.`
            : "Nhập khoản chi theo tháng và cụm sân để tính lợi nhuận."}
        </DialogDescription>
      </DialogHeader>

      {select(
        "month",
        "Tháng",
        monthOptions.map((m) => ({ value: m, label: formatMonthKey(m) })),
        editing,
      )}
      {select(
        "venueId",
        "Cụm sân",
        [
          { value: "", label: "Chọn cụm sân" },
          ...venueOptions.map((v) => ({
            value: String(v.id),
            label: v.isActive ? v.name : `${v.name} (Ngừng hoạt động)`,
          })),
        ],
        editing,
      )}
      {select("category", "Danh mục", [
        { value: "", label: "Chọn danh mục" },
        ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY_LABELS[c] })),
      ])}

      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <MoneyField
            id={id("amount")}
            label="Số tiền (₫)"
            ref={field.ref}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            disabled={pending}
            error={errors.amount?.message}
          />
        )}
      />

      <Field data-invalid={!!errors.note}>
        <FieldLabel htmlFor={id("note")}>Ghi chú</FieldLabel>
        <Textarea
          id={id("note")}
          rows={3}
          disabled={pending}
          aria-invalid={!!errors.note}
          aria-describedby={`${id("note-count")}${errors.note ? ` ${id("note")}-error` : ""}`}
          {...register("note")}
        />
        <FieldDescription id={id("note-count")}>
          {noteLength}/{NOTE_MAX}
        </FieldDescription>
        {errors.note && <FieldError id={`${id("note")}-error`}>{errors.note.message}</FieldError>}
      </Field>

      {banner && <FormAlert message={banner} />}

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
        <DialogClose asChild>
          <Button type="button" variant="outline" className={TOUCH_TARGET} disabled={pending}>
            Huỷ
          </Button>
        </DialogClose>
        <Button type="submit" className={TOUCH_TARGET} disabled={pending} aria-busy={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? "Đang lưu…" : banner ? "Thử lại" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}

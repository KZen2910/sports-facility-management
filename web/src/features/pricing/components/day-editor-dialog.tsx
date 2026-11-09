"use client";

import { useMemo, useState } from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldError as FormFieldError,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/form/form-alert";
import { SelectField } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { formatInteger, formatOpeningHours } from "@/lib/format";
import { toFormError } from "@/lib/form-errors";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  MAX_RULES_PER_DAY,
  makeDayRulesFormSchema,
  type DayRulesFormSchema,
  type DayRulesFormValues,
} from "@/lib/validation/pricing";
import type { z } from "zod";
import { useSaveDay } from "../api";
import { gapWarning, previewGaps } from "../coverage";
import { dayLabel, type DayOfWeek } from "../days";
import { PRICING_ERROR_MESSAGES } from "../errors";
import { endTimeOptions, startTimeOptions } from "../time-options";
import type { DayPricing, PricingVenue } from "../types";
import { FULLSCREEN_DIALOG } from "./dialog-layout";

type DayEditorDialogProps = {
  courtId: number;
  courtName: string;
  venue: PricingVenue;
  dayOfWeek: DayOfWeek;
  day: DayPricing | undefined;
  onClose: () => void;
};

type FormOutput = z.output<DayRulesFormSchema>;
type RowField = "startTime" | "endTime" | "pricePerHour";

/** Lỗi của một ô trong dòng `rules.i` (RHF lồng theo đường dẫn). */
type RowErrors = Partial<Record<RowField, FormFieldError>>;

/**
 * Dialog sửa khung giá của một ngày (US-02, design 4): RHF + useFieldArray, giờ mốc 30 phút, ô giá
 * định dạng `300.000`, lỗi dưới từng ô (client + máy chủ), xem trước khoảng chưa có giá. Lưu thay cả
 * ngày (BR-12). Đóng khi còn thay đổi → hỏi "Bỏ thay đổi?"; tải lại / đóng tab → beforeunload.
 */
export function DayEditorDialog({
  courtId,
  courtName,
  venue,
  dayOfWeek,
  day,
  onClose,
}: DayEditorDialogProps) {
  const { openTime, closeTime } = venue;
  const schema = useMemo(() => makeDayRulesFormSchema(openTime, closeTime), [openTime, closeTime]);
  const save = useSaveDay(courtId);
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const form = useForm<DayRulesFormValues, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      rules: (day?.rules ?? []).map((r) => ({
        startTime: r.startTime,
        endTime: r.endTime,
        pricePerHour: Number(r.pricePerHour),
      })),
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "rules" });
  const rows = useWatch({ control: form.control, name: "rules" }) ?? [];
  const { isDirty, errors } = form.formState;
  const dirty = isDirty && !save.isSuccess;
  useUnsavedChangesGuard(dirty);

  const label = dayLabel(dayOfWeek);
  const gaps = gapWarning(previewGaps(rows, openTime, closeTime));
  const rowErrors = (index: number): RowErrors =>
    (errors.rules?.[index] as RowErrors | undefined) ?? {};
  const listError = errors.rules?.root?.message ?? errors.rules?.message;

  const requestClose = () => {
    if (save.isPending) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  // Dòng mới: bắt đầu từ giờ kết thúc của dòng cuối (hoặc giờ mở cửa), kết thúc ở giờ đóng cửa.
  // Dòng cuối đã tới giờ đóng cửa thì gợi ý khoảng chưa có giá đầu tiên (nếu còn).
  const addRow = () => {
    const start = rows.at(-1)?.endTime ?? openTime;
    const firstGap = previewGaps(rows, openTime, closeTime)[0]?.split(" – ");
    const useGap = start >= closeTime && firstGap?.length === 2;
    append(
      {
        startTime: useGap ? (firstGap[0] ?? start) : start,
        endTime: useGap ? (firstGap[1] ?? closeTime) : closeTime,
        pricePerHour: undefined,
      },
      { shouldFocus: false },
    );
  };

  const onSubmit = (input: FormOutput) => {
    if (save.isPending) return;
    setBanner(null);
    save.mutate(
      { dayOfWeek, rules: input.rules },
      {
        onSuccess: () => {
          toast.success("Đã lưu bảng giá");
          onClose();
        },
        onError: (error) => {
          const fieldNames = rows.flatMap((_, i) =>
            (["startTime", "endTime", "pricePerHour"] as const).map(
              (f) => `rules.${i}.${f}` as const,
            ),
          );
          const result = toFormError(error, {
            fields: fieldNames,
            messages: PRICING_ERROR_MESSAGES,
          });
          result.fieldErrors.forEach(({ field, message }) => form.setError(field, { message }));
          setBanner(result.banner);
        },
      },
    );
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent className={FULLSCREEN_DIALOG}>
          <form
            noValidate
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex min-h-0 flex-1 flex-col gap-4"
          >
            <DialogHeader className="pr-10">
              <DialogTitle>Sửa giá {label}</DialogTitle>
              <DialogDescription>
                {courtName} · Giờ mở cửa {formatOpeningHours(openTime, closeTime)}. Lưu sẽ thay toàn
                bộ khung giá của {label}.
              </DialogDescription>
            </DialogHeader>

            <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              {banner && <FormAlert message={banner} />}

              {fields.length === 0 ? (
                <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                  {label} chưa có khung giá. Bấm &quot;Thêm khung&quot; để bắt đầu.
                </p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {fields.map((field, index) => {
                    const row = rows[index];
                    const rowLabel = row ? `${row.startTime} – ${row.endTime}` : `${index + 1}`;
                    const rowError = rowErrors(index);
                    return (
                      <li key={field.id}>
                        <fieldset className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-start">
                          <legend className="sr-only">Khung {index + 1}</legend>
                          <Controller
                            control={form.control}
                            name={`rules.${index}.startTime`}
                            render={({ field: f }) => (
                              <SelectField
                                id={`rule-${index}-start`}
                                label="Bắt đầu"
                                name={f.name}
                                value={f.value}
                                onChange={f.onChange}
                                onBlur={f.onBlur}
                                options={startTimeOptions(openTime, closeTime, f.value).map(
                                  (t) => ({ value: t, label: t }),
                                )}
                                error={rowError.startTime}
                              />
                            )}
                          />
                          <Controller
                            control={form.control}
                            name={`rules.${index}.endTime`}
                            render={({ field: f }) => (
                              <SelectField
                                id={`rule-${index}-end`}
                                label="Kết thúc"
                                name={f.name}
                                value={f.value}
                                onChange={f.onChange}
                                onBlur={f.onBlur}
                                options={endTimeOptions(openTime, closeTime, f.value).map((t) => ({
                                  value: t,
                                  label: t,
                                }))}
                                error={rowError.endTime}
                              />
                            )}
                          />
                          <Controller
                            control={form.control}
                            name={`rules.${index}.pricePerHour`}
                            render={({ field: f }) => (
                              <PriceField
                                id={`rule-${index}-price`}
                                name={f.name}
                                value={f.value}
                                onChange={f.onChange}
                                onBlur={f.onBlur}
                                inputRef={f.ref}
                                error={rowError.pricePerHour}
                              />
                            )}
                          />
                          <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-[1.375rem]">
                            <Button
                              type="button"
                              variant="ghost"
                              className={cn(TOUCH_TARGET, "text-destructive")}
                              aria-label={`Xoá khung ${rowLabel}`}
                              onClick={() => remove(index)}
                            >
                              <Trash2 aria-hidden="true" />
                              <span className="sm:sr-only">Xoá</span>
                            </Button>
                          </div>
                        </fieldset>
                      </li>
                    );
                  })}
                </ol>
              )}

              {listError && <p className="text-sm text-destructive">{listError}</p>}

              <Button
                type="button"
                variant="outline"
                className={cn(TOUCH_TARGET, "self-start")}
                onClick={addRow}
                disabled={fields.length >= MAX_RULES_PER_DAY}
              >
                <Plus aria-hidden="true" />
                Thêm khung
              </Button>

              <p
                aria-live="polite"
                className={cn(
                  "flex items-start gap-1.5 text-sm",
                  gaps ? "text-amber-800 dark:text-amber-200" : "text-muted-foreground",
                )}
              >
                {gaps && <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
                {gaps ?? "Các khung đã phủ kín giờ mở cửa."}
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className={TOUCH_TARGET}
                onClick={requestClose}
                disabled={save.isPending}
              >
                Huỷ
              </Button>
              <Button
                type="submit"
                className={TOUCH_TARGET}
                disabled={save.isPending || !isDirty}
                aria-busy={save.isPending}
              >
                {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
                {save.isPending ? "Đang lưu..." : "Lưu"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Bỏ thay đổi?"
        description={<p>Bạn có thay đổi chưa lưu. Bỏ thay đổi?</p>}
        confirmLabel="Bỏ thay đổi"
        destructive
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </>
  );
}

type PriceFieldProps = {
  id: string;
  name: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  onBlur: () => void;
  inputRef: (element: HTMLInputElement | null) => void;
  error?: FormFieldError;
};

/**
 * Ô giá mỗi giờ: hiện `300.000`, lưu số trong form (bỏ dấu chấm); ô trống → undefined để báo
 * "Vui lòng nhập giá" (Q-QA-03). Chỉ nhận chữ số, nên không có giá âm / lẻ từ bàn phím.
 */
function PriceField({ id, name, value, onChange, onBlur, inputRef, error }: PriceFieldProps) {
  const describedBy = `${id}-suffix${error ? ` ${id}-error` : ""}`;
  return (
    <Field data-invalid={!!error} className="col-span-2 sm:col-span-1">
      <FieldLabel htmlFor={id}>Giá mỗi giờ</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          name={name}
          ref={inputRef}
          inputMode="numeric"
          autoComplete="off"
          className={cn(TOUCH_TARGET, "pr-16 tabular-nums")}
          value={value === undefined ? "" : formatInteger(value)}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, 12);
            onChange(digits === "" ? undefined : Number(digits));
          }}
          onBlur={onBlur}
          aria-invalid={!!error}
          aria-describedby={describedBy}
        />
        <span
          id={`${id}-suffix`}
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
        >
          ₫/giờ
        </span>
      </div>
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

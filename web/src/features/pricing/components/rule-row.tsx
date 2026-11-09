"use client";

import { Controller, type Control, type FieldError as FormFieldError } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { SelectField } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { DayRulesFormSchema, DayRulesFormValues } from "@/lib/validation/pricing";
import type { z } from "zod";
import { endTimeOptions, startTimeOptions } from "../time-options";

type RuleRowProps = {
  index: number;
  control: Control<DayRulesFormValues, unknown, z.output<DayRulesFormSchema>>;
  openTime: string;
  closeTime: string;
  /** "06:00 – 17:00" cho aria-label nút xoá. */
  rowLabel: string;
  onRemove: () => void;
};

const toOptions = (times: readonly string[]) => times.map((t) => ({ value: t, label: t }));

/**
 * Một khung giá trong dialog sửa ngày: giờ bắt đầu, giờ kết thúc (mốc 30 phút trong giờ mở cửa),
 * giá mỗi giờ và nút xoá. Lỗi mỗi ô lấy từ `fieldState` của Controller (client + máy chủ), không
 * cần ép kiểu `errors.rules[i]`.
 */
export function RuleRow({ index, control, openTime, closeTime, rowLabel, onRemove }: RuleRowProps) {
  return (
    <fieldset className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-start">
      <legend className="sr-only">Khung {index + 1}</legend>
      <Controller
        control={control}
        name={`rules.${index}.startTime`}
        render={({ field: f, fieldState }) => (
          <SelectField
            id={`rule-${index}-start`}
            label="Bắt đầu"
            name={f.name}
            value={f.value}
            onChange={f.onChange}
            onBlur={f.onBlur}
            options={toOptions(startTimeOptions(openTime, closeTime, f.value))}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        control={control}
        name={`rules.${index}.endTime`}
        render={({ field: f, fieldState }) => (
          <SelectField
            id={`rule-${index}-end`}
            label="Kết thúc"
            name={f.name}
            value={f.value}
            onChange={f.onChange}
            onBlur={f.onBlur}
            options={toOptions(endTimeOptions(openTime, closeTime, f.value))}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        control={control}
        name={`rules.${index}.pricePerHour`}
        render={({ field: f, fieldState }) => (
          <PriceField
            id={`rule-${index}-price`}
            name={f.name}
            value={f.value}
            onChange={f.onChange}
            onBlur={f.onBlur}
            inputRef={f.ref}
            error={fieldState.error}
          />
        )}
      />
      <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-[1.375rem]">
        <Button
          type="button"
          variant="ghost"
          className={cn(TOUCH_TARGET, "text-destructive")}
          aria-label={`Xoá khung ${rowLabel}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" />
          <span className="sm:sr-only">Xoá</span>
        </Button>
      </div>
    </fieldset>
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

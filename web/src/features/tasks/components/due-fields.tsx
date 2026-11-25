"use client";

import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { SelectField, type SelectOption } from "@/components/form/select-field";
import { Button } from "@/components/ui/button";
import type { TaskContent, TaskFormValues } from "@/lib/validation/tasks";
import { TIME_OPTIONS, dueDateOptions } from "../form-values";

// Ô "Hạn" của sheet (design 4.1, F-2): ngày (hôm nay .. +90 theo giờ máy chủ, "Không có hạn") + giờ
// bước 15 phút theo giờ Việt Nam; "Bỏ hạn" xoá hạn.

const NONE = "none";
const TIME_SELECT: SelectOption[] = TIME_OPTIONS.map((t) => ({ value: t, label: t }));

type Props = {
  form: UseFormReturn<TaskFormValues, unknown, TaskContent>;
  /** Giờ "bây giờ" chốt lúc mở form (ms). */
  openedAt: number;
  /** Ngày hạn lúc mở form: hạn đã qua vẫn có trong danh sách. */
  initialDueDate: string;
};

export function DueFields({ form, openedAt, initialDueDate }: Props) {
  const dueDate = useWatch({ control: form.control, name: "dueDate" });
  const { errors } = form.formState;
  const dateOptions: SelectOption[] = [
    { value: NONE, label: "Không có hạn" },
    ...dueDateOptions(openedAt, initialDueDate),
  ];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium" id="task-due-label">
          Hạn
        </span>
        {dueDate !== "" && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-2 lg:h-9"
            onClick={() => {
              form.setValue("dueDate", "", { shouldDirty: true });
              form.clearErrors(["dueDate", "dueTime"]);
            }}
          >
            Bỏ hạn
          </Button>
        )}
      </div>
      <div className="grid grid-cols-[1fr_7.5rem] items-start gap-3">
        <Controller
          control={form.control}
          name="dueDate"
          render={({ field }) => (
            <SelectField
              id="task-due-date"
              label="Ngày"
              value={field.value === "" ? NONE : field.value}
              options={dateOptions}
              error={errors.dueDate}
              onChange={(v) => field.onChange(v === NONE ? "" : v)}
              onBlur={field.onBlur}
            />
          )}
        />
        <Controller
          control={form.control}
          name="dueTime"
          render={({ field }) => (
            <SelectField
              id="task-due-time"
              label="Giờ"
              value={field.value}
              options={TIME_SELECT}
              disabled={dueDate === ""}
              error={errors.dueTime}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </div>
      <p className="text-xs text-muted-foreground">Giờ chọn theo bước 15 phút, giờ Việt Nam.</p>
    </div>
  );
}

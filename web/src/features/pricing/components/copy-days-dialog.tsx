"use client";

import { useId, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { copyDaysSchema } from "@/lib/validation/pricing";
import { useCopyDays } from "../api";
import {
  DAY_ORDER,
  WEEKDAYS,
  WEEKEND,
  dayLabel,
  joinDayLabels,
  sortDays,
  type DayOfWeek,
} from "../days";
import { detailMessages, pricingErrorMessage } from "../errors";
import type { DayPricing } from "../types";
import { FULLSCREEN_DIALOG_NARROW } from "./dialog-layout";

type CopyDaysDialogProps = {
  courtId: number;
  fromDay: DayOfWeek;
  days: DayPricing[];
  onClose: () => void;
};

/**
 * "Áp dụng cho ngày khác" (US-03, design 4): chọn ngày đích bằng checkbox, chọn nhanh ngày thường /
 * cuối tuần (Q4), cảnh báo ngày đích đang có khung sẽ bị thay thế (AC-03.2).
 */
export function CopyDaysDialog({ courtId, fromDay, days, onClose }: CopyDaysDialogProps) {
  const copy = useCopyDays(courtId);
  const [selected, setSelected] = useState<Set<DayOfWeek>>(new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const groupId = useId();

  const targets = DAY_ORDER.filter((d) => d !== fromDay);
  const hasRules = (d: DayOfWeek) => (days.find((x) => x.dayOfWeek === d)?.rules.length ?? 0) > 0;
  const replaced = sortDays(selected).filter(hasRules);
  const toDays = sortDays(selected);
  const valid = copyDaysSchema.safeParse({ fromDay, toDays }).success;

  const toggle = (day: DayOfWeek, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(day);
      else next.delete(day);
      return next;
    });
  const pick = (preset: readonly DayOfWeek[]) =>
    setSelected(new Set(preset.filter((d) => d !== fromDay)));

  const submit = () => {
    if (copy.isPending || !valid) return;
    setErrors([]);
    copy.mutate(
      { fromDay, toDays },
      {
        onSuccess: () => {
          toast.success(`Đã áp dụng cho ${toDays.length} ngày`);
          onClose();
        },
        onError: (error) => {
          const details = detailMessages(error);
          setErrors(details.length > 0 ? details : [pricingErrorMessage(error, "copy-days")]);
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !copy.isPending && onClose()}>
      <DialogContent className={FULLSCREEN_DIALOG_NARROW}>
        <DialogHeader className="pr-10">
          <DialogTitle>Áp dụng {dayLabel(fromDay)} cho ngày khác</DialogTitle>
          <DialogDescription>
            Các ngày được chọn sẽ có đúng các khung giá của {dayLabel(fromDay)}.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {errors.length > 0 && <ErrorList messages={errors} />}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pick(WEEKDAYS)}
            >
              Ngày thường (T2–T6)
            </Button>
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pick(WEEKEND)}
            >
              Cuối tuần (T7, CN)
            </Button>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend id={groupId} className="mb-2 text-sm font-medium">
              Ngày đích
            </legend>
            {targets.map((day) => {
              const id = `${groupId}-${day}`;
              return (
                <div key={day} className={cn("flex items-center gap-3", TOUCH_MIN)}>
                  <Checkbox
                    id={id}
                    checked={selected.has(day)}
                    onCheckedChange={(checked) => toggle(day, checked === true)}
                  />
                  <Label htmlFor={id} className={cn("flex-1 cursor-pointer", TOUCH_MIN)}>
                    {dayLabel(day)}
                    {hasRules(day) && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · đang có khung giá
                      </span>
                    )}
                  </Label>
                </div>
              );
            })}
          </fieldset>

          {replaced.length > 0 && (
            <p
              role="status"
              className="flex items-start gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Bảng giá hiện có của {joinDayLabels(replaced)} sẽ bị thay thế
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            onClick={onClose}
            disabled={copy.isPending}
          >
            Huỷ
          </Button>
          <Button
            type="button"
            className={TOUCH_TARGET}
            onClick={submit}
            disabled={copy.isPending || !valid}
            aria-busy={copy.isPending}
          >
            {copy.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {copy.isPending ? "Đang áp dụng..." : "Áp dụng"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lỗi từ máy chủ: một câu → khung báo lỗi; nhiều câu (details) → danh sách. */
export function ErrorList({ messages }: { messages: string[] }) {
  if (messages.length === 1) return <FormAlert message={messages[0] ?? ""} />;
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <ul className="list-disc space-y-1 pl-4">
        {messages.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

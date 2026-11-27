"use client";

import { useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { formatOpeningHours } from "@/lib/format";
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
import { gapWarning, previewGaps, suggestNewRow } from "../coverage";
import { applyServerErrors } from "../day-form-errors";
import { dayLabel, type DayOfWeek } from "../days";
import type { DayPricing, PricingVenue } from "../types";
import { FULLSCREEN_DIALOG } from "./dialog-layout";
import { RuleRow } from "./rule-row";

type DayEditorDialogProps = {
  courtId: number;
  courtName: string;
  venue: PricingVenue;
  dayOfWeek: DayOfWeek;
  day: DayPricing | undefined;
  onClose: () => void;
};

type FormOutput = z.output<DayRulesFormSchema>;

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
  const listError = errors.rules?.root?.message ?? errors.rules?.message;

  const requestClose = () => {
    if (save.isPending) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const addRow = () =>
    append(
      { ...suggestNewRow(rows, openTime, closeTime), pricePerHour: undefined },
      { shouldFocus: false },
    );

  const onSubmit = (input: FormOutput) => {
    if (save.isPending) return;
    setBanner(null);
    save.mutate(
      { dayOfWeek, rules: input.rules },
      {
        onSuccess: () => {
          toast.success(`Đã lưu bảng giá ${label} của ${courtName}`);
          onClose();
        },
        onError: (error) => setBanner(applyServerErrors(error, rows.length, form.setError)),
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
                    return (
                      <li key={field.id}>
                        <RuleRow
                          index={index}
                          control={form.control}
                          openTime={openTime}
                          closeTime={closeTime}
                          rowLabel={rowLabel}
                          onRemove={() => remove(index)}
                        />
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

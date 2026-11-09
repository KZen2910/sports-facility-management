"use client";

import { useId, useState } from "react";
import { Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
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
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { MAX_TARGET_COURTS } from "@/lib/validation/pricing";
import { useCopyCourts, useCopyTargets } from "../api";
import { LOAD_TARGETS_ERROR, detailMessages, pricingErrorMessage } from "../errors";
import type { CopyTarget } from "../types";
import { ErrorList } from "./copy-days-dialog";
import { FULLSCREEN_DIALOG_NARROW } from "./dialog-layout";

type CopyCourtsDialogProps = {
  courtId: number;
  courtName: string;
  onClose: () => void;
};

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** Sắp theo tên cụm, rồi tên sân ("Sân 2" trước "Sân 10"), design 2.6. */
const sortTargets = (targets: readonly CopyTarget[]): CopyTarget[] =>
  [...targets].sort(
    (a, b) =>
      collator.compare(a.venue.name, b.venue.name) ||
      collator.compare(a.name, b.name) ||
      a.id - b.id,
  );

/**
 * "Sao chép sang sân khác" (US-04, design 4): sân con cùng môn, mặc định cùng cụm, công tắc "Hiện
 * sân ở cụm khác" (Q2); sân không vừa giờ mở cửa bị vô hiệu (AC-04.3); bước xác nhận thay thế.
 */
export function CopyCourtsDialog({ courtId, courtName, onClose }: CopyCourtsDialogProps) {
  const targets = useCopyTargets(courtId, true);
  const copy = useCopyCourts(courtId);
  const [showOther, setShowOther] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [step, setStep] = useState<"select" | "confirm">("select");
  const [errors, setErrors] = useState<string[]>([]);
  const baseId = useId();

  const all = sortTargets(targets.data ?? []);
  const visible = all.filter((t) => t.sameVenue || showOther);
  const otherCount = all.length - all.filter((t) => t.sameVenue).length;
  const chosen = all.filter((t) => selected.has(t.id));
  const replacedCount = chosen.filter((t) => t.ruleCount > 0).length;

  const toggle = (id: number, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const changeShowOther = (checked: boolean) => {
    setShowOther(checked);
    // Không giữ lựa chọn đang bị ẩn
    if (!checked) {
      setSelected(
        (prev) => new Set([...prev].filter((id) => all.find((t) => t.id === id)?.sameVenue)),
      );
    }
  };

  const submit = () => {
    if (copy.isPending || chosen.length === 0) return;
    setErrors([]);
    copy.mutate(
      { targetCourtIds: chosen.map((t) => t.id) },
      {
        onSuccess: (result) => {
          toast.success(`Đã sao chép bảng giá sang ${result.courtCount} sân`);
          onClose();
        },
        onError: (error) => {
          const details = detailMessages(error);
          setErrors(details.length > 0 ? details : [pricingErrorMessage(error, "copy-courts")]);
          setStep("select");
          // Danh sách đã cũ (sân đích đổi môn / không còn): tải lại
          if (isApiError(error) && error.code === "INVALID_TARGET_COURT") {
            setSelected(new Set());
            void targets.refetch();
          }
        },
      },
    );
  };

  let body;
  if (targets.isPending) {
    body = (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Đang tải danh sách sân con</span>
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  } else if (targets.isError) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3 text-sm">
        <p className="font-medium">{LOAD_TARGETS_ERROR}</p>
        <p className="text-muted-foreground">{pricingErrorMessage(targets.error, "load")}</p>
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          onClick={() => void targets.refetch()}
        >
          <RotateCcw aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  } else if (step === "confirm") {
    body = (
      <div className="flex flex-col gap-3 text-sm">
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {replacedCount > 0
            ? `Bảng giá hiện có của ${replacedCount} sân sẽ bị thay thế`
            : `${chosen.length} sân sẽ có bảng giá giống ${courtName}`}
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {chosen.map((t) => (
            <li key={t.id}>
              {t.name} <span className="text-muted-foreground">({t.venue.name})</span>
            </li>
          ))}
        </ul>
      </div>
    );
  } else {
    body = (
      <>
        {otherCount > 0 && (
          <div className={cn("flex items-center gap-3", TOUCH_MIN)}>
            <Checkbox
              id={`${baseId}-other`}
              checked={showOther}
              onCheckedChange={(checked) => changeShowOther(checked === true)}
            />
            <Label htmlFor={`${baseId}-other`} className={cn("cursor-pointer", TOUCH_MIN)}>
              Hiện sân ở cụm khác ({otherCount})
            </Label>
          </div>
        )}
        {visible.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            Không có sân con nào cùng môn
            {otherCount > 0 && !showOther ? " trong cụm này" : ""}
          </p>
        ) : (
          <fieldset className="flex flex-col divide-y rounded-lg border">
            <legend className="sr-only">Sân đích</legend>
            {visible.map((t) => (
              <TargetRow
                key={t.id}
                id={`${baseId}-${t.id}`}
                target={t}
                checked={selected.has(t.id)}
                onChange={(checked) => toggle(t.id, checked)}
              />
            ))}
          </fieldset>
        )}
      </>
    );
  }

  const ready = !targets.isPending && !targets.isError;
  return (
    <Dialog open onOpenChange={(open) => !open && !copy.isPending && onClose()}>
      <DialogContent className={FULLSCREEN_DIALOG_NARROW}>
        <DialogHeader className="pr-10">
          <DialogTitle>Sao chép bảng giá sang sân khác</DialogTitle>
          <DialogDescription>
            Bảng giá 7 ngày của {courtName} sẽ thay toàn bộ bảng giá của các sân được chọn (cùng
            môn).
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {errors.length > 0 && <ErrorList messages={errors} />}
          {body}
        </div>

        <DialogFooter>
          {step === "confirm" ? (
            <>
              <Button
                type="button"
                variant="outline"
                className={TOUCH_TARGET}
                onClick={() => setStep("select")}
                disabled={copy.isPending}
              >
                Quay lại
              </Button>
              <Button
                type="button"
                className={TOUCH_TARGET}
                onClick={submit}
                disabled={copy.isPending}
                aria-busy={copy.isPending}
              >
                {copy.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
                {copy.isPending ? "Đang sao chép..." : "Sao chép"}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onClose}>
                Huỷ
              </Button>
              <Button
                type="button"
                className={TOUCH_TARGET}
                onClick={() => setStep("confirm")}
                disabled={!ready || chosen.length === 0 || chosen.length > MAX_TARGET_COURTS}
              >
                Tiếp tục{chosen.length > 0 ? ` (${chosen.length})` : ""}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TargetRow({
  id,
  target,
  checked,
  onChange,
}: {
  id: string;
  target: CopyTarget;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const disabled = !target.fitsOpeningHours;
  const notes = [
    !target.sameVenue ? target.venue.name : null,
    target.ruleCount > 0 ? "Đã có bảng giá" : null,
    !target.isActive || !target.venue.isActive ? "Ngừng hoạt động" : null,
  ].filter((n): n is string => n !== null);
  return (
    <div className={cn("flex items-start gap-3 px-3 py-2.5", TOUCH_MIN, disabled && "opacity-60")}>
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked && !disabled}
        disabled={disabled}
        onCheckedChange={(value) => onChange(value === true)}
        aria-describedby={`${id}-desc`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Label htmlFor={id} className={cn("cursor-pointer", disabled && "cursor-not-allowed")}>
          {target.name}
        </Label>
        <p id={`${id}-desc`} className="text-xs text-muted-foreground">
          {[...notes, disabled ? "Ngoài giờ mở cửa của cụm" : null]
            .filter((n): n is string => n !== null)
            .join(" · ") || target.venue.name}
        </p>
      </div>
    </div>
  );
}

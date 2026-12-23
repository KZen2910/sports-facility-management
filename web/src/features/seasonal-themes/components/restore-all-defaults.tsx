"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { applySavedConfig } from "@/components/theme/season-runtime";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { useSaveSeasonalTheme } from "../api";
import { saveOutcome } from "../errors";
import { describeRestore, differsFromDefaults } from "../restore";
import { toFormValues, type AdminSeasonalTheme } from "../schema";
import { isLunarConfig } from "@/lib/seasonal-theme";

// Nút "Khôi phục mặc định tất cả" (thiết kế lại 2026-12): xác nhận rồi lưu từng chủ đề khác mặc định
// bằng API lưu hiện có (đúng version). Lỗi từng chủ đề nêu tên; xong thì làm mới danh sách.

type Props = {
  themes: readonly AdminSeasonalTheme[];
  /** Tên các thẻ đang có thay đổi chưa lưu (sẽ bị bỏ). */
  dirtyNames: readonly string[];
  /** Sau khi chạy xong (kể cả lỗi một phần): làm mới danh sách và đặt lại các form. */
  onDone: () => void;
};

type Failure = { name: string; message: string };

export function RestoreAllDefaults({ themes, dirtyNames, onDone }: Props) {
  const router = useRouter();
  const hintId = useId();
  const save = useSaveSeasonalTheme();
  const [open, setOpen] = useState(false);
  const [failures, setFailures] = useState<Failure[]>([]);
  const changed = themes.filter(differsFromDefaults);
  const allDefault = changed.length === 0;

  const run = async () => {
    const failed: Failure[] = [];
    for (const theme of changed) {
      try {
        const saved = await save.mutateAsync({
          themeId: theme.id,
          values: toFormValues(theme.defaults),
          version: theme.version,
          calendar: isLunarConfig(theme) ? "LUNAR" : undefined,
        });
        applySavedConfig(saved);
      } catch (error) {
        const outcome = saveOutcome(error);
        if (outcome.kind === "login") {
          router.push(`/login?next=${encodeURIComponent("/admin/settings")}`);
          return;
        }
        const message =
          outcome.kind === "form"
            ? (outcome.banner ?? outcome.fieldErrors[0]?.message ?? "")
            : outcome.message;
        failed.push({ name: theme.name, message });
      }
    }
    setFailures(failed);
    onDone();
    if (failed.length === 0) {
      setOpen(false);
      toast.success("Đã khôi phục mặc định");
    }
  };

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        disabled={allDefault || save.isPending}
        aria-describedby={allDefault ? hintId : undefined}
        onClick={() => {
          setFailures([]);
          setOpen(true);
        }}
      >
        <RotateCcw aria-hidden="true" />
        Khôi phục mặc định tất cả
      </Button>
      {allDefault && (
        <p id={hintId} className="text-sm text-foreground/75">
          Tất cả đang dùng mặc định
        </p>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setFailures([]);
        }}
        title="Khôi phục mặc định tất cả?"
        description={
          allDefault ? (
            <p>Tất cả chủ đề đang dùng mặc định.</p>
          ) : (
            <>
              <p>Các chủ đề sau sẽ được lưu về mặc định:</p>
              <ul className="list-disc pl-5">
                {changed.map((theme) => (
                  <li key={theme.id}>{describeRestore(theme)}</li>
                ))}
              </ul>
              {dirtyNames.length > 0 && (
                <p>Thay đổi chưa lưu ở {dirtyNames.join(", ")} sẽ bị bỏ.</p>
              )}
            </>
          )
        }
        confirmLabel="Khôi phục"
        pending={save.isPending}
        loading={allDefault}
        onConfirm={() => void run()}
      >
        {failures.length > 0 && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <p className="font-medium">Chưa khôi phục được:</p>
            <ul className="list-disc pl-5">
              {failures.map((failure) => (
                <li key={failure.name}>
                  {failure.name}: {failure.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

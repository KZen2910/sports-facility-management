"use client";

import { type UseFormRegister } from "react-hook-form";
import { SectionError } from "@/components/feedback/section-error";
import { FieldError } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api";
import { formatTime, formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MOVE_FORM_MESSAGES, type MoveFormValues } from "@/lib/validation/admin-bookings";
import { moveErrorMessage, readErrorMessage } from "../errors";
import { isSlotSelectable, slotLabel } from "../move";
import type { MoveOptions } from "../types";

export const MOVE_SLOTS_ERROR_TITLE = "Không tải được giờ trống";
export const MOVE_NO_COURTS_TITLE = "Không có sân cùng môn đang hoạt động";
export const MOVE_NO_FREE_SLOTS_TEXT = "Ngày này không còn giờ trống, hãy chọn ngày khác";

type SectionProps = {
  disabled: boolean;
  dateValid: boolean;
  options: {
    isPending: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  data: MoveOptions | undefined;
  court: MoveOptions["courts"][number] | undefined;
  noFree: boolean;
  /** Hiện lỗi "Chọn giờ bắt đầu" (đã bấm gửi mà chưa chọn giờ). */
  showStartError: boolean;
  register: UseFormRegister<MoveFormValues>;
  onPick: () => void;
};

/** Phần "Giờ bắt đầu" của hộp Dời đơn: đủ 4 trạng thái (tải, lỗi + thử lại, rỗng, lưới giờ). */
export function MoveSlotsSection({
  disabled,
  dateValid,
  options,
  data,
  court,
  noFree,
  showStartError,
  register,
  onPick,
}: SectionProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium">Giờ bắt đầu</legend>
      {noFree && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {MOVE_NO_FREE_SLOTS_TEXT}
        </p>
      )}
      <SlotsBody
        dateValid={dateValid}
        options={options}
        data={data}
        court={court}
        register={register}
        onPick={onPick}
      />
      {showStartError && <FieldError>{MOVE_FORM_MESSAGES.startRequired}</FieldError>}
    </fieldset>
  );
}

function SlotsBody({
  dateValid,
  options,
  data,
  court,
  register,
  onPick,
}: Pick<SectionProps, "dateValid" | "options" | "data" | "court" | "register" | "onPick">) {
  if (!dateValid) return null;
  if (options.isPending) return <SlotsSkeleton />;
  if (!data) {
    const error = options.error;
    const message =
      isApiError(error) && error.status >= 400 && error.status < 500
        ? moveErrorMessage(error)
        : readErrorMessage(error);
    return (
      <SectionError
        title={MOVE_SLOTS_ERROR_TITLE}
        message={message}
        onRetry={() => void options.refetch()}
      />
    );
  }
  if (data.courts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
        {MOVE_NO_COURTS_TITLE}
      </p>
    );
  }
  return <SlotGrid court={court} register={register} onPick={onPick} />;
}

// --- Lưới giờ ---------------------------------------------------------------------------------

type SlotGridProps = {
  court: MoveOptions["courts"][number] | undefined;
  register: UseFormRegister<MoveFormValues>;
  onPick: () => void;
};

/** Nhóm radio gốc (mũi tên chọn, Tab vào nhóm một lần); giờ không chọn được bị `disabled`. */
function SlotGrid({ court, register, onPick }: SlotGridProps) {
  if (!court) return null;
  return (
    <div
      role="radiogroup"
      aria-label="Giờ bắt đầu"
      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
    >
      {court.slots.map((slot) => {
        const selectable = isSlotSelectable(slot);
        return (
          <label
            key={slot.startAt}
            className={cn(
              "relative flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-md border px-1 py-1.5 text-center text-sm",
              "has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:ring-2 has-[:checked]:ring-primary",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              !selectable && "cursor-not-allowed bg-muted/50 text-muted-foreground",
            )}
          >
            <input
              type="radio"
              value={slot.startAt}
              disabled={!selectable}
              className="sr-only"
              {...register("startAt", { onChange: onPick })}
            />
            <span className="font-medium tabular-nums">{formatTime(slot.startAt)}</span>
            <span className="text-xs">{slotLabel(slot)}</span>
            {slot.status === "FREE" && slot.totalPrice !== null && (
              <span className="text-xs tabular-nums">{formatVnd(slot.totalPrice)}</span>
            )}
          </label>
        );
      })}
    </div>
  );
}

function SlotsSkeleton() {
  return (
    <div
      role="status"
      data-testid="move-slots-skeleton"
      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
    >
      <span className="sr-only">Đang tải giờ trống</span>
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

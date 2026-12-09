"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Controller } from "react-hook-form";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { addDays, vnDateOf } from "@/features/browse/dates";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  formatBookingCode,
  formatDurationLong,
  formatTimeRange,
  formatWeekdayDate,
} from "@/lib/format";
import { TOUCH_SELECT, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { MOVE_WINDOW_DAYS } from "../move";
import type { AdminBookingDetail } from "../types";
import { useMoveFormState } from "../use-move-form-state";
import { MoveSlotsSection } from "./move-slots-section";

// Hộp "Dời đơn" (design admin-calendar-dnd 4.3, US-02): mở từ bảng chi tiết, dùng ở mọi cỡ màn hình
// và cho bàn phím. ≥ 640px là Dialog; < 640px là Sheet từ đáy, toàn chiều rộng. Form React Hook
// Form + Zod: Ngày (min hôm nay, max +84), Sân (cùng cụm, cùng môn, đang hoạt động – từ
// `move-options`), Giờ bắt đầu (nhóm radio, mốc 30 phút, thời lượng cố định). Tóm tắt "Mới: … (cũ
// …)" chính là xác nhận giá: bấm "Dời đơn" là xong, không hỏi lần hai. Lỗi khi gửi hiện TRONG hộp,
// giữ lựa chọn (AC-02.5). Focus vào ô "Ngày" khi mở; đóng thì nơi gọi trả focus về nút "Dời đơn".

export const MOVE_DIALOG_TITLE = "Dời đơn";
export const MOVE_SUBMIT_LABEL = "Dời đơn";
export const MOVE_PENDING_LABEL = "Đang dời…";

type Props = {
  booking: AdminBookingDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Bây giờ" theo đồng hồ máy chủ (ms), null khi chưa biết: không đặt min / max cho ô ngày. */
  now: number | null;
  /** Trả focus về nút "Dời đơn" khi đóng. */
  onCloseAutoFocus?: (event: Event) => void;
};

export function MoveBookingDialog({ booking, open, onOpenChange, now, onCloseAutoFocus }: Props) {
  const wide = useMediaQuery("(min-width: 640px)");
  const [pending, setPending] = useState(false);
  const guardedChange = (next: boolean) => {
    // Đang gửi: không đóng giữa chừng (kết quả còn chưa biết)
    if (!pending || next) onOpenChange(next);
  };
  const title = booking
    ? `${MOVE_DIALOG_TITLE} ${formatBookingCode(booking.id)}`
    : MOVE_DIALOG_TITLE;
  const description = booking
    ? `${booking.venue.name} – ${booking.court.name} · ${formatWeekdayDate(vnDateOf(booking.startAt))} ${formatTimeRange(booking.startAt, booking.endAt)}`
    : "";

  const form =
    open && booking ? (
      <MoveForm
        key={booking.id}
        booking={booking}
        now={now}
        wide={wide}
        onDone={() => onOpenChange(false)}
        onPendingChange={setPending}
      />
    ) : null;

  const focusDate = (event: Event) => {
    event.preventDefault();
    document.getElementById(DATE_FIELD_ID)?.focus();
  };

  if (wide) {
    return (
      <Dialog open={open} onOpenChange={guardedChange}>
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          onOpenAutoFocus={focusDate}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {form}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Sheet open={open} onOpenChange={guardedChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] overflow-y-auto"
        onOpenAutoFocus={focusDate}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className="pr-14">
          <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {form}
      </SheetContent>
    </Sheet>
  );
}

const DATE_FIELD_ID = "move-date";

type FormProps = {
  booking: AdminBookingDetail;
  now: number | null;
  wide: boolean;
  onDone: () => void;
  onPendingChange: (pending: boolean) => void;
};

function MoveForm({ booking, now, wide, onDone, onPendingChange }: FormProps) {
  const id = useId();
  const state = useMoveFormState({ booking, now, onDone, onPendingChange });
  const { form, today, originalDate, summary, banner, setBanner, isPending, canSubmit } = state;
  const { register, control, setValue, formState } = form;
  const dateError = formState.errors.date?.message;
  const dateErrorId = `${id}-date-error`;

  const footerButtons = (
    <>
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        disabled={isPending}
        onClick={onDone}
      >
        Thôi
      </Button>
      <Button
        type="submit"
        form={`${id}-form`}
        className={TOUCH_TARGET}
        disabled={!canSubmit || isPending}
        aria-busy={isPending}
      >
        {isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {isPending ? MOVE_PENDING_LABEL : MOVE_SUBMIT_LABEL}
      </Button>
    </>
  );

  return (
    <>
      <form
        id={`${id}-form`}
        onSubmit={state.submit}
        noValidate
        className={cn("flex flex-col gap-4", !wide && "px-4")}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field data-invalid={!!dateError}>
            <FieldLabel htmlFor={DATE_FIELD_ID}>Ngày</FieldLabel>
            <Input
              id={DATE_FIELD_ID}
              type="date"
              className={TOUCH_TARGET}
              min={today ?? undefined}
              max={today ? addDays(today, MOVE_WINDOW_DAYS) : undefined}
              aria-invalid={!!dateError}
              aria-describedby={dateError ? dateErrorId : undefined}
              {...register("date", {
                onChange: (event: { target: { value: string } }) => {
                  setBanner(null);
                  // Giờ chọn của ngày khác không còn nghĩa; về lại ngày cũ thì chọn lại chỗ hiện tại
                  setValue("startAt", event.target.value === originalDate ? booking.startAt : "", {
                    shouldValidate: false,
                  });
                },
              })}
            />
            {dateError && <FieldError id={dateErrorId}>{dateError}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-court`}>Sân</FieldLabel>
            <Controller
              control={control}
              name="courtId"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    setBanner(null);
                    field.onChange(value);
                  }}
                >
                  <SelectTrigger id={`${id}-court`} className={cn("w-full", TOUCH_SELECT)}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      state.data?.courts ?? [{ id: booking.court.id, name: booking.court.name }]
                    ).map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>

        <p className="text-sm text-muted-foreground">Thời lượng cố định: {durationText(booking)}</p>

        <MoveSlotsSection
          disabled={isPending}
          dateValid={state.dateValid}
          options={state.options}
          data={state.data}
          court={state.court}
          noFree={state.noFree}
          showStartError={!!formState.errors.startAt && !summary && formState.isSubmitted}
          register={register}
          onPick={() => setBanner(null)}
        />

        <p aria-live="polite" className="min-h-5 text-sm font-medium">
          {summary}
        </p>
        {banner && <FormAlert message={banner} />}
      </form>
      {wide ? (
        <DialogFooter>{footerButtons}</DialogFooter>
      ) : (
        <SheetFooter className="flex-col-reverse sm:flex-row">{footerButtons}</SheetFooter>
      )}
    </>
  );
}

function durationText(booking: AdminBookingDetail): string {
  const minutes = Math.round((Date.parse(booking.endAt) - Date.parse(booking.startAt)) / 60_000);
  return formatDurationLong(minutes);
}

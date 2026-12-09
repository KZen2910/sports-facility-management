"use client";

import { useEffect, useId, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Controller, useForm, useWatch, type UseFormRegister } from "react-hook-form";
import { SectionError } from "@/components/feedback/section-error";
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
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, vnDateOf } from "@/features/browse/dates";
import { useMediaQuery } from "@/hooks/use-media-query";
import { isApiError } from "@/lib/api";
import {
  formatBookingCode,
  formatDuration,
  formatTime,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
} from "@/lib/format";
import { TOUCH_SELECT, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  MOVE_FORM_MESSAGES,
  makeMoveFormSchema,
  type MoveFormValues,
} from "@/lib/validation/admin-bookings";
import { useMoveBooking, useMoveOptions } from "../api";
import { moveErrorMessage, priceChangedTotal, readErrorMessage } from "../errors";
import { MOVE_WINDOW_DAYS, isSlotSelectable, moveSummaryText, slotLabel } from "../move";
import type { AdminBookingDetail, MoveOptions, MoveSlot } from "../types";
import { useMovedToast } from "../use-moved-toast";

// Hộp "Dời đơn" (design admin-calendar-dnd 4.3, US-02): mở từ bảng chi tiết, dùng ở mọi cỡ màn hình
// và cho bàn phím. ≥ 640px là Dialog; < 640px là Sheet từ đáy, toàn chiều rộng. Form React Hook
// Form + Zod: Ngày (min hôm nay, max +84), Sân (cùng cụm, cùng môn, đang hoạt động – từ
// `move-options`), Giờ bắt đầu (nhóm radio, mốc 30 phút, thời lượng cố định). Tóm tắt "Mới: … (cũ
// …)" chính là xác nhận giá: bấm "Dời đơn" là xong, không hỏi lần hai. Lỗi khi gửi hiện TRONG hộp,
// giữ lựa chọn (AC-02.5). Focus vào ô "Ngày" khi mở; đóng thì nơi gọi trả focus về nút "Dời đơn".

export const MOVE_DIALOG_TITLE = "Dời đơn";
export const MOVE_SUBMIT_LABEL = "Dời đơn";
export const MOVE_PENDING_LABEL = "Đang dời…";
export const MOVE_SLOTS_ERROR_TITLE = "Không tải được giờ trống";
export const MOVE_NO_COURTS_TITLE = "Không có sân cùng môn đang hoạt động";
export const MOVE_NO_FREE_SLOTS_TEXT = "Ngày này không còn giờ trống, hãy chọn ngày khác";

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

// Giá người dùng đã xác nhận lại sau 409 PRICE_CHANGED, gắn với đúng lựa chọn đó
type PriceOverride = { courtId: string; startAt: string; price: string };

function MoveForm({ booking, now, wide, onDone, onPendingChange }: FormProps) {
  const id = useId();
  const today = now === null ? null : vnDateOf(new Date(now));
  const originalDate = vnDateOf(booking.startAt);
  const move = useMoveBooking();
  const showMoved = useMovedToast();
  const lockRef = useRef(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [override, setOverride] = useState<PriceOverride | null>(null);

  const form = useForm<MoveFormValues>({
    resolver: zodResolver(makeMoveFormSchema(today, MOVE_WINDOW_DAYS)),
    defaultValues: {
      date: originalDate,
      courtId: String(booking.court.id),
      startAt: booking.startAt,
    },
  });
  const { register, control, handleSubmit, setValue, formState } = form;
  const [date, courtId, startAt] = useWatch({ control, name: ["date", "courtId", "startAt"] });

  // Chỉ hỏi API khi ngày hợp lệ và trong cửa sổ dời
  const dateValid = makeMoveFormSchema(today, MOVE_WINDOW_DAYS).shape.date.safeParse(date).success;
  const options = useMoveOptions(booking.id, dateValid ? date : null);
  const data: MoveOptions | undefined = options.data?.data;

  const court = data?.courts.find((c) => String(c.id) === courtId);
  const slot: MoveSlot | undefined = court?.slots.find((s) => s.startAt === startAt);
  const selectable = slot !== undefined && isSlotSelectable(slot);
  const unchanged = courtId === String(booking.court.id) && startAt === booking.startAt;
  const price =
    override && override.courtId === courtId && override.startAt === startAt
      ? override.price
      : (slot?.totalPrice ?? null);
  const durationMinutes = data?.booking.durationMinutes ?? null;
  const endAt =
    durationMinutes === null ? null : new Date(Date.parse(startAt) + durationMinutes * 60_000);
  const canSubmit = selectable && !unchanged && price !== null && endAt !== null;

  useEffect(() => {
    onPendingChange(move.isPending);
  }, [move.isPending, onPendingChange]);

  const onValid = async (values: MoveFormValues) => {
    if (lockRef.current || !canSubmit || price === null) return;
    lockRef.current = true;
    setBanner(null);
    try {
      const response = await move.mutateAsync({
        id: booking.id,
        courtId: Number(values.courtId),
        startAt: values.startAt,
        expectedPrice: price,
        expected: {
          courtId: booking.court.id,
          startAt: booking.startAt,
          status: booking.status,
        },
      });
      onDone();
      showMoved(response);
    } catch (error) {
      const total = priceChangedTotal(error);
      // Giá đổi giữa lúc xem và lúc bấm: cập nhật giá mới vào tóm tắt, người dùng bấm lại (BR-06)
      if (total !== null)
        setOverride({ courtId: values.courtId, startAt: values.startAt, price: total });
      setBanner(moveErrorMessage(error));
    } finally {
      lockRef.current = false;
    }
  };

  const dateError = formState.errors.date?.message;
  const dateErrorId = `${id}-date-error`;
  const bodyState = (() => {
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
    return <SlotGrid court={court} register={register} onPick={() => setBanner(null)} />;
  })();

  const noFree =
    data !== undefined &&
    data.courts.length > 0 &&
    !data.courts.some((c) => c.slots.some((s) => s.status === "FREE" && s.totalPrice !== null));

  const summary =
    canSubmit && court && endAt
      ? moveSummaryText({
          courtName: court.name,
          startAt,
          endAt: endAt.toISOString(),
          price,
          oldPrice: booking.totalPrice,
        })
      : null;

  const footerButtons = (
    <>
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        disabled={move.isPending}
        onClick={onDone}
      >
        Thôi
      </Button>
      <Button
        type="submit"
        form={`${id}-form`}
        className={TOUCH_TARGET}
        disabled={!canSubmit || move.isPending}
        aria-busy={move.isPending}
      >
        {move.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {move.isPending ? MOVE_PENDING_LABEL : MOVE_SUBMIT_LABEL}
      </Button>
    </>
  );

  return (
    <>
      <form
        id={`${id}-form`}
        onSubmit={(event) => void handleSubmit(onValid)(event)}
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
                    {(data?.courts ?? [{ id: booking.court.id, name: booking.court.name }]).map(
                      (c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>

        <p className="text-sm text-muted-foreground">Thời lượng cố định: {durationText(booking)}</p>

        <fieldset className="flex min-w-0 flex-col gap-2" disabled={move.isPending}>
          <legend className="mb-1 text-sm font-medium">Giờ bắt đầu</legend>
          {noFree && (
            <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
              {MOVE_NO_FREE_SLOTS_TEXT}
            </p>
          )}
          {bodyState}
          {formState.errors.startAt && !summary && formState.isSubmitted && (
            <FieldError>{MOVE_FORM_MESSAGES.startRequired}</FieldError>
          )}
        </fieldset>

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
  return formatDuration(minutes).replace(/(\d+) giờ (\d+)$/, "$1 giờ $2 phút");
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

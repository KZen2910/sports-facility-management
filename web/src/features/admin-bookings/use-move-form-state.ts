"use client";

import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { vnDateOf } from "@/features/browse/dates";
import { makeMoveFormSchema, type MoveFormValues } from "@/lib/validation/admin-bookings";
import { useMoveBooking, useMoveOptions } from "./api";
import { moveErrorMessage, priceChangedTotal } from "./errors";
import { MOVE_WINDOW_DAYS, isSlotSelectable, moveSummaryText } from "./move";
import type { AdminBookingDetail, MoveOptions, MoveSlot } from "./types";
import { useMovedToast } from "./use-moved-toast";

// Giá người dùng đã xác nhận lại sau 409 PRICE_CHANGED, gắn với đúng lựa chọn đó
type PriceOverride = { courtId: string; startAt: string; price: string };

type Args = {
  booking: AdminBookingDetail;
  now: number | null;
  onDone: () => void;
  onPendingChange: (pending: boolean) => void;
};

/**
 * Trạng thái của form "Dời đơn": React Hook Form + Zod, tải `move-options` theo ngày, tính giá /
 * tóm tắt, gửi (có khoá chống bấm đúp) và xử lý lỗi gửi (giữ lựa chọn, cập nhật giá khi PRICE_CHANGED).
 */
export function useMoveFormState({ booking, now, onDone, onPendingChange }: Args) {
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
  const { control, handleSubmit } = form;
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

  return {
    form,
    today,
    originalDate,
    dateValid,
    options,
    data,
    court,
    canSubmit,
    noFree,
    summary,
    banner,
    setBanner,
    isPending: move.isPending,
    submit: (event: React.FormEvent<HTMLFormElement>) => void handleSubmit(onValid)(event),
  };
}

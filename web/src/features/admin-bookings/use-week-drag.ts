"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { vnDateOf } from "@/features/browse/dates";
import { toast } from "@/lib/toast";
import { moveOptionsQueryOptions, refreshAdminBookings, useMoveBooking } from "./api";
import { moveErrorMessage, moveMessageForCode } from "./errors";
import {
  canDropOn,
  cellId,
  findBlock,
  moveBlock,
  moveToastText,
  parseCellId,
  parseDraggableId,
  priceDiffers,
  targetStartAt,
  whenText,
} from "./move";
import type { AdminCalendar, AdminCalendarResponse } from "./types";
import { useMovedToast } from "./use-moved-toast";

// Luồng thả khối đơn trên bảng tuần (design admin-calendar-dnd 4.2, FE-7, AC-01.1..AC-01.8):
//   1. cập nhật lạc quan (setQueryData): khối sang ô mới, nhãn "Đang dời…", không kéo được nữa
//   2. fetchQuery move-options ở đúng ngày + sân: BUSY / PAST / thiếu giá → báo ngay, KHÔNG POST
//   3. giá bằng giá cũ → POST ngay; khác → hộp xác nhận ("Thôi" / Esc → về chỗ cũ, không POST)
//   4. thành công → toast "Đã dời … " + "Hoàn tác"; lỗi → khôi phục bản cũ + toast theo mã
// Trả khối về chỗ cũ = khôi phục đúng bản lịch đã lưu trước bước 1.

export type DropConfirm = {
  bookingId: number;
  fromCourt: string;
  toCourt: string;
  /** "Thứ Bảy 28/11/2026 18:00 – 19:30" */
  fromWhen: string;
  toWhen: string;
  oldPrice: string;
  newPrice: string;
};

type Args = {
  calendar: AdminCalendar;
  /** Key TanStack Query của lịch đang hiển thị (để cập nhật lạc quan). */
  calendarKey: QueryKey;
  /** "Bây giờ" theo máy chủ (ms); null → dùng đồng hồ máy chỉ để tô ô cấm (máy chủ vẫn kiểm lại). */
  now: number | null;
};

export function useWeekDrag({ calendar, calendarKey, now }: Args) {
  const queryClient = useQueryClient();
  const move = useMoveBooking();
  const showMoved = useMovedToast();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [disabledCells, setDisabledCells] = useState<ReadonlySet<string>>(new Set());
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(new Set());
  const [confirm, setConfirm] = useState<DropConfirm | null>(null);
  const [liveText, setLiveText] = useState("");
  const resolveRef = useRef<((ok: boolean) => void) | null>(null);
  const inFlight = useRef(new Set<number>());

  const setPending = (id: number, on: boolean) =>
    setPendingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const onDragStart = useCallback(
    ({ active }: DragStartEvent) => {
      const id = parseDraggableId(active.id);
      const found = id === null ? null : findBlock(calendar, id);
      if (id === null || !found) return;
      setActiveId(id);
      // Ô cấm tính MỘT lần ở đây (cùng môn, ngày trong cửa sổ, giờ mới sau bây giờ, khác ô cũ)
      const clock = now ?? Date.now();
      const disabled = new Set<string>();
      for (const court of calendar.courts) {
        for (const date of calendar.days) {
          const ok = canDropOn({
            booking: {
              courtId: found.court.id,
              sportId: found.court.sport.id,
              startAt: found.booking.startAt,
            },
            court: { id: court.id, sportId: court.sport.id, isActive: court.isActive },
            date,
            now: clock,
          });
          if (!ok) disabled.add(cellId(court.id, date));
        }
      }
      setDisabledCells(disabled);
    },
    [calendar, now],
  );

  // Đóng hộp xác nhận (nếu còn mở) khi rời trang: promise đang chờ trả "không đồng ý"
  useEffect(
    () => () => {
      resolveRef.current?.(false);
      resolveRef.current = null;
    },
    [],
  );

  /** Mở hộp xác nhận đổi giá; trả true khi quản trị bấm đồng ý. */
  const askConfirm = useCallback(
    (info: DropConfirm) =>
      new Promise<boolean>((resolve) => {
        resolveRef.current = resolve;
        setConfirm(info);
      }),
    [],
  );

  const run = useCallback(
    async (current: AdminCalendar, bookingId: number, courtId: number, date: string) => {
      const found = findBlock(current, bookingId);
      const target = current.courts.find((c) => c.id === courtId);
      if (!found || !target || inFlight.current.has(bookingId)) return;
      const { court: fromCourt, booking } = found;
      const startAt = targetStartAt(booking, date);
      const duration = Date.parse(booking.endAt) - Date.parse(booking.startAt);
      const endAt = new Date(Date.parse(startAt) + duration).toISOString();

      inFlight.current.add(bookingId);
      setPending(bookingId, true);
      // 1. Lạc quan
      queryClient.setQueryData<AdminCalendarResponse>(calendarKey, (old) =>
        old ? { ...old, data: moveBlock(old.data, bookingId, { courtId, startAt, endAt }) } : old,
      );
      // Khôi phục đúng khối này (không đụng phần còn lại của tuần, kể cả khi lịch vừa được tải lại):
      // chỉ trả về khi khối vẫn đang nằm ở ô lạc quan.
      const restore = () =>
        queryClient.setQueryData<AdminCalendarResponse>(calendarKey, (old) => {
          if (!old) return old;
          const now = findBlock(old.data, bookingId);
          if (!now || now.court.id !== courtId || now.booking.startAt !== startAt) return old;
          return {
            ...old,
            data: moveBlock(old.data, bookingId, {
              courtId: fromCourt.id,
              startAt: booking.startAt,
              endAt: booking.endAt,
            }),
          };
        });
      const fail = (message: string) => {
        restore();
        toast.error(message);
        setLiveText(message);
      };
      try {
        // 2. Giá + tình trạng ở đúng giờ đó
        const options = await queryClient.fetchQuery(
          moveOptionsQueryOptions(bookingId, date, courtId),
        );
        const slot = options.data.courts
          .find((c) => c.id === courtId)
          ?.slots.find((s) => s.startAt === startAt);
        if (!slot) return fail(moveMessageForCode("COURT_UNAVAILABLE"));
        if (slot.status === "BUSY") {
          fail(moveMessageForCode("BOOKING_CONFLICT"));
          void refreshAdminBookings(queryClient);
          return;
        }
        if (slot.status === "PAST") return fail(moveMessageForCode("PAST_TIME"));
        if (slot.totalPrice === null) return fail(moveMessageForCode("NO_PRICE_RULE"));

        // 3. Giá khác → hỏi xác nhận
        if (priceDiffers(slot.totalPrice, booking.totalPrice)) {
          const ok = await askConfirm({
            bookingId,
            fromCourt: fromCourt.name,
            toCourt: target.name,
            fromWhen: whenText(booking.startAt, booking.endAt),
            toWhen: whenText(startAt, endAt),
            oldPrice: booking.totalPrice,
            newPrice: slot.totalPrice,
          });
          if (!ok) {
            restore();
            return;
          }
        }

        // 4. Gửi
        const response = await move.mutateAsync({
          id: bookingId,
          courtId,
          startAt,
          expectedPrice: slot.totalPrice,
          expected: { courtId: fromCourt.id, startAt: booking.startAt, status: booking.status },
        });
        showMoved(response);
        const moved = response.data.booking;
        setLiveText(
          moveToastText({
            bookingId: moved.id,
            courtName: moved.court.name,
            startAt: moved.startAt,
            endAt: moved.endAt,
          }),
        );
      } catch (error) {
        // BOOKING_CHANGED / BOOKING_CONFLICT: useMoveBooking đã tải lại lịch
        fail(moveErrorMessage(error));
      } finally {
        inFlight.current.delete(bookingId);
        setPending(bookingId, false);
      }
    },
    [askConfirm, calendarKey, move, queryClient, showMoved],
  );

  const onDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      setActiveId(null);
      setDisabledCells(new Set());
      // Thả ra ngoài mọi ô (AC-01.4): không làm gì, khối về chỗ cũ
      if (!over) return;
      const bookingId = parseDraggableId(active.id);
      const cell = parseCellId(over.id);
      if (bookingId === null || cell === null) return;
      const found = findBlock(calendar, bookingId);
      // Đúng ô cũ → không làm gì
      if (
        !found ||
        (found.court.id === cell.courtId && vnDateOf(found.booking.startAt) === cell.date)
      ) {
        return;
      }
      void run(calendar, bookingId, cell.courtId, cell.date);
    },
    [calendar, run],
  );

  const onDragCancel = useCallback(() => {
    setActiveId(null);
    setDisabledCells(new Set());
  }, []);

  const answerConfirm = (ok: boolean) => {
    resolveRef.current?.(ok);
    resolveRef.current = null;
    setConfirm(null);
  };

  const courtName = useMemo(() => {
    const names = new Map(calendar.courts.map((c) => [c.id, c.name]));
    return (id: number) => names.get(id) ?? null;
  }, [calendar.courts]);

  return {
    activeId,
    disabledCells,
    pendingIds,
    confirm,
    liveText,
    courtName,
    onDragStart,
    onDragEnd,
    onDragCancel,
    answerConfirm,
  };
}

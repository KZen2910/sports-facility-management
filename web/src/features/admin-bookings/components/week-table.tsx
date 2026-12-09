"use client";

import { useMemo } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { QueryKey } from "@tanstack/react-query";
import { GripVertical, Repeat } from "lucide-react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { vnDateOf } from "@/features/browse/dates";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatBookingCode } from "@/lib/format";
import { cn } from "@/lib/utils";
import { dayColumnLabel } from "../calendar";
import { MOVED_LABEL, cellId, draggableId, findBlock, priceChangeText } from "../move";
import {
  MOVE_ROLE_DESCRIPTION,
  MOVE_SR_INSTRUCTIONS,
  makeMoveAnnouncements,
} from "../move-announcements";
import type { AdminCalendar, AdminCalendarBooking, BookingStatus } from "../types";
import { useWeekDrag } from "../use-week-drag";

type CalendarBooking = AdminCalendarBooking;

/** Chuột / bút phải rê ≥ 5px mới bắt đầu kéo; bấm thường vẫn mở chi tiết (design 4.2, TC-146). */
export const MOUSE_ACTIVATION = { distance: 5 } as const;

/** Đơn của mỗi sân theo ngày VN – nhóm một lần cho cả bảng (thay vì lọc lại ở từng ô 7 × số sân). */
function groupByCourtAndDay(
  courts: AdminCalendar["courts"],
): Map<number, Map<string, CalendarBooking[]>> {
  const result = new Map<number, Map<string, CalendarBooking[]>>();
  for (const court of courts) {
    const byDay = new Map<string, CalendarBooking[]>();
    for (const b of court.bookings) {
      const day = vnDateOf(b.startAt);
      const list = byDay.get(day);
      if (list) list.push(b);
      else byDay.set(day, [b]);
    }
    result.set(court.id, byDay);
  }
  return result;
}

const NO_BOOKINGS: readonly CalendarBooking[] = [];

// Bảng tuần của lịch tổng ≥ 1024px (design 4.2, AC-05.1): hàng = sân con (tên + môn, nhãn "Ngừng
// hoạt động"), cột = 7 ngày ("T2 23/11"); cột hôm nay tô nền + aria-current="date". Mỗi ô liệt kê
// khối <button> "18:00 – 19:30 · Nguyễn Văn An" + nhãn trạng thái chữ, theo giờ (API đã sắp). Hàng
// tiêu đề và cột sân dính khi cuộn. Khối mang data-booking-id để bảng chi tiết trả focus (Q-QA-06).

type Props = {
  calendar: AdminCalendar;
  today: string | null;
  onOpen: (bookingId: number) => void;
  /** Key TanStack Query của lịch này, để cập nhật lạc quan khi thả khối đơn. */
  calendarKey: QueryKey;
  /** "Bây giờ" theo máy chủ (ms), null khi chưa biết. */
  now: number | null;
};

const BLOCK_CLASS: Record<BookingStatus, string> = {
  CHECKED_IN:
    "border-sky-300 bg-sky-50 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950 dark:hover:bg-sky-900",
  PENDING:
    "border-amber-300 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60 dark:hover:bg-amber-950",
  CONFIRMED: "border-primary/40 bg-card hover:bg-accent",
  CANCELLED:
    "border-zinc-300 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800",
};

const BLOCK_BASE =
  "flex min-h-11 w-full flex-col items-start gap-1 rounded-md border px-2 py-1.5 text-left text-xs shadow-xs transition-colors";

/** Nội dung khối đơn (dùng cho khối trong ô và bản sao `DragOverlay`). */
function BlockBody({ booking, moving }: { booking: CalendarBooking; moving: boolean }) {
  return (
    <>
      <span className="flex w-full items-start gap-1">
        {booking.canMove && !moving && (
          <GripVertical
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 cursor-grab text-muted-foreground"
          />
        )}
        <span className="font-medium break-words">
          <span className="tabular-nums">
            {booking.startTime} – {booking.endTime}
          </span>{" "}
          · {booking.customer.name}
        </span>
      </span>
      <BookingStatusBadge status={booking.status} />
      {(booking.recurring || booking.moved) && (
        <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-foreground/80">
          {booking.recurring && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3.5" aria-hidden="true" />
              Định kỳ {booking.recurring.index}/{booking.recurring.weeks}
            </span>
          )}
          {booking.moved && (
            <span className="rounded-full border border-zinc-400 px-1.5 text-[11px] text-zinc-800 dark:border-zinc-500 dark:text-zinc-100">
              {MOVED_LABEL}
            </span>
          )}
        </span>
      )}
      {moving && (
        <span role="status" className="text-xs font-semibold text-primary">
          Đang dời…
        </span>
      )}
    </>
  );
}

type BlockProps = {
  booking: CalendarBooking;
  moving: boolean;
  dragging: boolean;
  onOpen: (bookingId: number) => void;
};

function DraggableBlock({ booking, moving, dragging, onOpen }: BlockProps) {
  const draggable = booking.canMove && !moving;
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: draggableId(booking.id),
    disabled: !draggable,
  });
  return (
    <button
      type="button"
      ref={setNodeRef}
      data-booking-id={booking.id}
      aria-busy={moving || undefined}
      onClick={() => onOpen(booking.id)}
      {...(draggable ? { ...attributes, ...listeners } : {})}
      {...(draggable ? { "aria-roledescription": MOVE_ROLE_DESCRIPTION } : {})}
      className={cn(
        BLOCK_BASE,
        "focus-ring",
        BLOCK_CLASS[booking.status],
        draggable && "cursor-grab",
        dragging && "opacity-50",
        moving && "opacity-70",
      )}
    >
      <BlockBody booking={booking} moving={moving} />
    </button>
  );
}

type CellProps = {
  courtId: number;
  day: string;
  isToday: boolean;
  bookings: readonly CalendarBooking[];
  activeId: number | null;
  disabled: boolean;
  pendingIds: ReadonlySet<number>;
  onOpen: (bookingId: number) => void;
};

function DayCell({
  courtId,
  day,
  isToday,
  bookings,
  activeId,
  disabled,
  pendingIds,
  onOpen,
}: CellProps) {
  const { setNodeRef, isOver } = useDroppable({ id: cellId(courtId, day), disabled });
  const dragging = activeId !== null;
  return (
    <td
      ref={setNodeRef}
      data-cell={cellId(courtId, day)}
      className={cn(
        "border-b px-1.5 py-1.5 align-top",
        isToday && "bg-sky-50 dark:bg-sky-950/60",
        // Ô hợp lệ đang trỏ: viền; ô cấm: con trỏ cấm, không tô
        dragging && !disabled && isOver && "ring-2 ring-primary ring-inset",
        dragging && disabled && "cursor-not-allowed",
      )}
    >
      {bookings.length > 0 && (
        <ul className="flex flex-col gap-1">
          {bookings.map((b) => (
            <li key={b.id}>
              <DraggableBlock
                booking={b}
                moving={pendingIds.has(b.id)}
                dragging={activeId === b.id}
                onOpen={onOpen}
              />
            </li>
          ))}
        </ul>
      )}
    </td>
  );
}

export function WeekTable({ calendar, today, onOpen, calendarKey, now }: Props) {
  const { days, courts } = calendar;
  const grouped = useMemo(() => groupByCourtAndDay(courts), [courts]);
  const drag = useWeekDrag({ calendar, calendarKey, now });
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: MOUSE_ACTIVATION }));
  const announcements = useMemo(() => makeMoveAnnouncements(drag.courtName), [drag.courtName]);
  const activeBlock = drag.activeId === null ? null : findBlock(calendar, drag.activeId);
  const confirm = drag.confirm;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onDragCancel={drag.onDragCancel}
      accessibility={{ announcements, screenReaderInstructions: MOVE_SR_INSTRUCTIONS }}
    >
      <div
        data-testid="week-table"
        className="max-h-[calc(100dvh-14rem)] min-h-64 overflow-auto rounded-lg border bg-background"
      >
        <table className="w-full min-w-[960px] table-fixed border-separate border-spacing-0 text-sm">
          <caption className="sr-only">Lịch tuần theo sân con</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-30 w-40 border-r border-b bg-background px-3 py-2 text-left font-medium"
              >
                Sân
              </th>
              {days.map((day) => {
                const isToday = day === today;
                return (
                  <th
                    key={day}
                    scope="col"
                    aria-current={isToday ? "date" : undefined}
                    className={cn(
                      "sticky top-0 z-20 border-b px-2 py-2 text-left font-medium whitespace-nowrap",
                      isToday ? "bg-sky-100 text-foreground dark:bg-sky-950" : "bg-background",
                    )}
                  >
                    {dayColumnLabel(day)}
                    {isToday && (
                      <>
                        <span className="sr-only">, hôm nay</span>
                        <span
                          aria-hidden="true"
                          className="ml-1.5 inline-block size-2 rounded-full bg-sky-700 align-middle dark:bg-sky-400"
                        />
                      </>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {courts.map((court) => (
              <tr key={court.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-b bg-background px-3 py-2 text-left align-top font-normal"
                >
                  <span className="block font-semibold">{court.name}</span>
                  <span className="block text-xs text-muted-foreground">{court.sport.name}</span>
                  {!court.isActive && (
                    <span className="mt-1 inline-block rounded-full border border-zinc-300 bg-zinc-100 px-1.5 text-[11px] font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100">
                      Ngừng hoạt động
                    </span>
                  )}
                </th>
                {days.map((day) => (
                  <DayCell
                    key={day}
                    courtId={court.id}
                    day={day}
                    isToday={day === today}
                    bookings={grouped.get(court.id)?.get(day) ?? NO_BOOKINGS}
                    activeId={drag.activeId}
                    disabled={drag.disabledCells.has(cellId(court.id, day))}
                    pendingIds={drag.pendingIds}
                    onOpen={onOpen}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DragOverlay dropAnimation={reducedMotion ? null : undefined}>
        {activeBlock && (
          <div className={cn(BLOCK_BASE, "shadow-lg", BLOCK_CLASS[activeBlock.booking.status])}>
            <BlockBody booking={activeBlock.booking} moving={false} />
          </div>
        )}
      </DragOverlay>
      <p role="status" aria-live="polite" className="sr-only" data-testid="move-live">
        {drag.liveText}
      </p>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && drag.answerConfirm(false)}
        title={confirm ? `Dời đơn ${formatBookingCode(confirm.bookingId)}?` : "Dời đơn?"}
        description={
          confirm ? (
            <>
              <p>
                {confirm.fromCourt}, {confirm.fromWhen} → {confirm.toCourt}, {confirm.toWhen}
              </p>
              <p className="font-medium text-foreground">
                {priceChangeText(confirm.oldPrice, confirm.newPrice)}
              </p>
            </>
          ) : (
            ""
          )
        }
        confirmLabel="Dời đơn"
        cancelLabel="Thôi"
        onConfirm={() => drag.answerConfirm(true)}
      />
    </DndContext>
  );
}

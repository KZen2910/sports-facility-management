import Link from "next/link";
import { CalendarDays, Clock, QrCode, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnDateOf } from "@/features/browse/dates";
import {
  formatBookingCode,
  formatDateString,
  formatDeadline,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
} from "@/lib/format";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { sessionLine } from "../recurring";
import type { MyBooking, MyBookingTab } from "../types";
import { AdminCancelNote } from "./admin-cancel-note";
import { BookingStatusBadge } from "./booking-status-badge";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Thẻ một đơn (design my-account 4.1, TC-115): mã, trạng thái, cụm (link khi còn hoạt động), sân,
// ngày có thứ, giờ (nửa đêm "24:00"), tổng tiền, "Thanh toán tại sân" [Q7]; chân thẻ theo trạng thái.
// Buổi của chuỗi định kỳ (design recurring-booking 4.5): nhãn "Định kỳ", dòng "Buổi k/n · …", và ở
// tab Sắp tới nút "Huỷ cả chuỗi" khi chuỗi còn buổi huỷ được, kể cả thẻ tự nó không huỷ được
// [Q-QA-06]. Đơn bị sân huỷ hộ: dưới "Đã huỷ lúc …" ghi "Sân đã huỷ đơn này: <lý do>" (admin-bookings
// 4.5, Q4).

const TET_TICKET_PAD =
  "[html[data-season=tet][data-season-scope^=site]_&]:pl-[84px] sm:[html[data-season=tet][data-season-scope^=site]_&]:pl-[108px]";

// B-18: thẻ không có chân vé có góc mây 18px (cách đáy 4px) ở dưới trái; đệm dưới 26px để góc không chạm dòng giá.
const TET_CARD_PAD = "[html[data-season=tet][data-season-scope^=site]_&]:pb-[26px]";

/** "Sân đã đổi lịch đơn này (trước: Sân 1 · 09/12/2026 18:00 – 19:30)" (admin-calendar-dnd AC-04.2). */
export function rescheduledText(from: NonNullable<MyBooking["rescheduledFrom"]>): string {
  return `Sân đã đổi lịch đơn này (trước: ${from.courtName} · ${formatDateString(vnDateOf(from.startAt))} ${formatTimeRange(from.startAt, from.endAt)})`;
}

/** Chân thẻ; mốc thời gian (ISO UTC) đi kèm nên khi hiển thị không phải đoán giá trị null. */
export type CardFooter =
  | { kind: "cancel"; deadline: string }
  | { kind: "overdue" }
  | { kind: "cancelled-at"; cancelledAt: string }
  | null;

/**
 * Phần chân thẻ: nút huỷ khi máy chủ báo `cancellable` VÀ "bây giờ" theo máy chủ chưa qua hạn
 * (AC-03.5); đơn sắp tới còn giữ chỗ mà không huỷ được → ghi chú quá hạn [Q19]; đơn đã huỷ có
 * `cancelledAt` → "Đã huỷ lúc …". `serverNow` null (chưa đo được) → tin `cancellable`.
 * Đơn còn giữ chỗ luôn có `cancelDeadline` (API chỉ trả null cho đơn đã huỷ); thiếu → không có nút.
 */
export function cardFooter(
  booking: MyBooking,
  tab: MyBookingTab,
  serverNow: number | null,
): CardFooter {
  const holding = booking.status === "PENDING" || booking.status === "CONFIRMED";
  const { cancelDeadline, cancelledAt } = booking;
  if (holding && booking.cancellable && cancelDeadline !== null) {
    const deadline = Date.parse(cancelDeadline);
    if (serverNow === null || (!Number.isNaN(deadline) && serverNow <= deadline)) {
      return { kind: "cancel", deadline: cancelDeadline };
    }
  }
  if (holding && tab === "upcoming") return { kind: "overdue" };
  if (booking.status === "CANCELLED" && cancelledAt) return { kind: "cancelled-at", cancelledAt };
  return null;
}

/**
 * Nút "Mã check-in": đơn đã xác nhận (chưa nhận sân, chưa huỷ) ở tab Sắp tới và chưa kết thúc theo giờ
 * máy chủ (wave6 1.4). Máy chủ vẫn kiểm lại khi cấp mã.
 */
export function canShowCheckInCode(
  booking: Pick<MyBooking, "status" | "endAt">,
  tab: MyBookingTab,
  serverNow: number | null,
): boolean {
  if (tab !== "upcoming" || booking.status !== "CONFIRMED") return false;
  const end = Date.parse(booking.endAt);
  return serverNow === null || (!Number.isNaN(end) && serverNow < end);
}

type Props = {
  booking: MyBooking;
  tab: MyBookingTab;
  serverNow: number | null;
  onCancel: (booking: MyBooking) => void;
  onCancelSeries: (recurringId: number) => void;
  /** Mở hộp thoại mã QR check-in; không truyền thì không có nút "Mã check-in". */
  onShowCode?: (booking: MyBooking) => void;
};

const CANCEL_BUTTON_CLASS =
  "h-11 flex-1 border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive sm:flex-none";

export function BookingCard({
  booking,
  tab,
  serverNow,
  onCancel,
  onCancelSeries,
  onShowCode,
}: Props) {
  const { court, venue, recurring } = booking;
  const footer = cardFooter(booking, tab, serverNow);
  const titleId = `booking-${booking.id}-title`;
  const seriesId =
    tab === "upcoming" && recurring !== null && recurring.cancellableCount > 0
      ? recurring.id
      : null;
  const showCode = onShowCode !== undefined && canShowCheckInCode(booking, tab, serverNow);
  const hasButtons = footer?.kind === "cancel" || seriesId !== null || showCode;
  // Chủ đề Tết, thẻ vé (tet.css, FE B-11): chỉ đơn sắp tới. Chừa chỗ cho cuống đỏ ở trái và cành mai ở góc trên
  // phải; ngoài Tết các lớp biến thể không khớp nên thẻ như cũ.
  const ticket = tab === "upcoming";

  return (
    <li>
      <article
        {...tourAttr("my-booking-card")}
        data-season-slot="ticket-body"
        data-ticket={ticket ? "" : undefined}
        aria-labelledby={titleId}
        className={cn(
          "relative flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs",
          ticket ? TET_TICKET_PAD : TET_CARD_PAD,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between gap-2",
            ticket &&
              "[html[data-season=tet][data-season-scope^=site]_&]:flex-wrap [html[data-season=tet][data-season-scope^=site]_&]:pr-14",
          )}
        >
          <span className="text-sm font-medium text-foreground/75">
            {formatBookingCode(booking.id)}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {recurring !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-400 bg-background px-2 py-0.5 text-xs font-medium text-zinc-800 dark:border-zinc-500 dark:text-zinc-100">
                <Repeat className="size-3.5" aria-hidden="true" />
                Định kỳ
              </span>
            )}
            <BookingStatusBadge status={booking.status} />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base leading-6 font-semibold break-words">
            {venue.isActive ? (
              <Link
                href={`/venues/${venue.slug}`}
                className={cn(
                  "inline-flex items-center underline-offset-4 hover:underline focus-visible:underline",
                  TOUCH_MIN,
                )}
              >
                {venue.name}
              </Link>
            ) : (
              venue.name
            )}
          </h2>
          <p className="text-sm text-foreground/75">
            {court.name} · {court.sport.name}
          </p>
          {recurring !== null && (
            <p className="text-sm text-foreground/75">{sessionLine(recurring)}</p>
          )}
          {booking.rescheduledFrom && (
            <p className="text-sm font-medium text-foreground/80">
              {rescheduledText(booking.rescheduledFrom)}
            </p>
          )}
        </div>

        <ul
          data-season-slot="ticket-stamp"
          className="relative flex flex-col gap-1 text-sm sm:flex-row sm:flex-wrap sm:gap-x-4"
        >
          <li className="flex items-center gap-1.5">
            <CalendarDays className="size-4 shrink-0 text-foreground/60" aria-hidden="true" />
            <span>
              <span className="sr-only">Ngày </span>
              {formatWeekdayDate(vnDateOf(booking.startAt))}
            </span>
          </li>
          <li className="flex items-center gap-1.5">
            <Clock className="size-4 shrink-0 text-foreground/60" aria-hidden="true" />
            <span>
              <span className="sr-only">Giờ </span>
              {formatTimeRange(booking.startAt, booking.endAt)}
            </span>
          </li>
        </ul>

        <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-lg font-bold">
            <span className="sr-only">Tổng </span>
            {formatVnd(booking.totalPrice)}
          </span>
          <span className="text-sm text-foreground/75">Thanh toán tại sân</span>
        </p>

        {(footer !== null || seriesId !== null || showCode) && (
          <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
            {footer?.kind === "cancel" && (
              <p className="text-sm text-foreground/75">
                Huỷ được trước {formatDeadline(footer.deadline)}
              </p>
            )}
            {footer?.kind === "overdue" && (
              <p className="text-sm text-foreground/75">
                Đã quá hạn huỷ online (trước giờ chơi 24 giờ)
              </p>
            )}
            {footer?.kind === "cancelled-at" && (
              <div className="flex flex-col gap-1">
                <p className="text-sm text-foreground/75">
                  Đã huỷ lúc {formatDeadline(footer.cancelledAt)}
                </p>
                {booking.cancelledBy === "ADMIN" && (
                  <AdminCancelNote reason={booking.cancelReason} />
                )}
              </div>
            )}
            {hasButtons && (
              <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                {showCode && (
                  <Button
                    type="button"
                    {...tourAttr("my-booking-code")}
                    aria-label={`Mã check-in đơn ${formatBookingCode(booking.id)}`}
                    onClick={() => onShowCode?.(booking)}
                    className="h-11 flex-1 sm:flex-none"
                  >
                    <QrCode aria-hidden="true" />
                    Mã check-in
                  </Button>
                )}
                {footer?.kind === "cancel" && (
                  <Button
                    type="button"
                    variant="outline"
                    {...tourAttr("my-booking-cancel")}
                    aria-label={`Huỷ đơn ${formatBookingCode(booking.id)}`}
                    onClick={() => onCancel(booking)}
                    className={CANCEL_BUTTON_CLASS}
                  >
                    Huỷ đơn
                  </Button>
                )}
                {seriesId !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    {...tourAttr("my-booking-cancel-series")}
                    aria-label={`Huỷ cả chuỗi định kỳ #${seriesId}`}
                    onClick={() => onCancelSeries(seriesId)}
                    className={CANCEL_BUTTON_CLASS}
                  >
                    Huỷ cả chuỗi
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    </li>
  );
}

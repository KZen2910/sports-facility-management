import Link from "next/link";
import { CalendarDays, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vnDateOf } from "@/features/browse/dates";
import { formatDeadline, formatTimeRange, formatVnd, formatWeekdayDate } from "@/lib/format";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { MyBooking, MyBookingTab } from "../types";
import { BookingStatusBadge } from "./booking-status-badge";

// Thẻ một đơn (design my-account 4.1, TC-115): mã, trạng thái, cụm (link khi còn hoạt động), sân,
// ngày có thứ, giờ (nửa đêm "24:00"), tổng tiền, "Thanh toán tại sân" [Q7]; chân thẻ theo trạng thái.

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

type Props = {
  booking: MyBooking;
  tab: MyBookingTab;
  serverNow: number | null;
  onCancel: (booking: MyBooking) => void;
};

export function BookingCard({ booking, tab, serverNow, onCancel }: Props) {
  const { court, venue } = booking;
  const footer = cardFooter(booking, tab, serverNow);
  const titleId = `booking-${booking.id}-title`;

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground/75">#{booking.id}</span>
          <BookingStatusBadge status={booking.status} />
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
        </div>

        <ul className="flex flex-col gap-1 text-sm sm:flex-row sm:flex-wrap sm:gap-x-4">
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

        {footer !== null && (
          <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
            {footer.kind === "cancel" && (
              <>
                <p className="text-sm text-foreground/75">
                  Huỷ được trước {formatDeadline(footer.deadline)}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  aria-label={`Huỷ đơn #${booking.id}`}
                  onClick={() => onCancel(booking)}
                  className={cn(
                    "border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive",
                    "h-11 sm:shrink-0",
                  )}
                >
                  Huỷ đơn
                </Button>
              </>
            )}
            {footer.kind === "overdue" && (
              <p className="text-sm text-foreground/75">
                Đã quá hạn huỷ online (trước giờ chơi 24 giờ)
              </p>
            )}
            {footer.kind === "cancelled-at" && (
              <p className="text-sm text-foreground/75">
                Đã huỷ lúc {formatDeadline(footer.cancelledAt)}
              </p>
            )}
          </div>
        )}
      </article>
    </li>
  );
}

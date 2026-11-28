"use client";

import { Repeat } from "lucide-react";
import { PhoneContact } from "@/components/contact/customer-contact";
import { Button } from "@/components/ui/button";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { vnDateOf } from "@/features/browse/dates";
import { checkedInLine } from "@/features/staff-schedule/components/booking-detail-sheet";
import { checkInState } from "@/features/staff-schedule/schedule";
import { formatBookingCode, formatTime, formatVnd, formatWeekdayDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { VerifiedBooking } from "../types";

// Thẻ đơn sau khi xác minh mã (design wave6 1.1): nhân viên nhìn đúng người, đúng giờ rồi mới bấm
// "Check-in". Quét KHÔNG tự check-in. Trạng thái nút theo giờ máy chủ (checkInState, BR-05).

type Props = {
  booking: VerifiedBooking;
  /** "Bây giờ" theo máy chủ (ms); null khi chưa biết thì không cho bấm. */
  serverNow: number | null;
  pending: boolean;
  /** Câu lỗi check-in giữ trong thẻ (lỗi tạm thời, tài khoản demo). */
  error: string | null;
  onCheckIn: () => void;
};

export function ScanResultCard({ booking, serverNow, pending, error, onCheckIn }: Props) {
  const titleId = `scan-result-${booking.id}`;
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span id={titleId} className="text-sm font-medium text-foreground/75">
          Đơn {formatBookingCode(booking.id)}
        </span>
        <BookingStatusBadge status={booking.status} />
      </div>

      <div className="flex flex-col gap-0.5">
        <p className="text-base font-semibold break-words">{booking.customer.name}</p>
        <p className="text-sm text-foreground/75">
          {booking.court.name} · {booking.venue.name}
        </p>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Giờ</dt>
        <dd>
          {booking.startTime} – {booking.endTime}, {formatWeekdayDate(vnDateOf(booking.startAt))}
        </dd>
        <dt className="text-muted-foreground">Check-in</dt>
        <dd>
          {formatTime(booking.checkIn.opensAt)} – {formatTime(booking.checkIn.closesAt)}
        </dd>
        <dt className="text-muted-foreground">Số điện thoại</dt>
        <dd className="min-w-0 break-words">
          {booking.customer.phone ? (
            <PhoneContact
              value={booking.customer.phone}
              masked={booking.customer.contactMasked}
              linkClassName="inline-flex min-h-11 items-center gap-1.5 font-medium text-primary underline underline-offset-4 lg:min-h-0"
            />
          ) : (
            <span className="text-muted-foreground">Chưa có số điện thoại</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Tổng tiền</dt>
        <dd>
          <span className="font-medium">{formatVnd(booking.totalPrice)}</span>
          <span className="block text-muted-foreground">Thanh toán tại sân</span>
        </dd>
        {booking.recurring && (
          <>
            <dt className="text-muted-foreground">Định kỳ</dt>
            <dd className="inline-flex items-center gap-1">
              <Repeat className="size-4" aria-hidden="true" />
              Buổi {booking.recurring.index}/{booking.recurring.weeks}
            </dd>
          </>
        )}
      </dl>

      {error && (
        <p role="alert" className="text-sm text-red-800 dark:text-red-300">
          {error}
        </p>
      )}

      <CheckInAction
        booking={booking}
        serverNow={serverNow}
        pending={pending}
        onCheckIn={onCheckIn}
      />
    </article>
  );
}

const NOTE_CLASS = "rounded-lg bg-muted px-3 py-3 text-center text-sm font-medium";

function CheckInAction({
  booking,
  serverNow,
  pending,
  onCheckIn,
}: {
  booking: VerifiedBooking;
  serverNow: number | null;
  pending: boolean;
  onCheckIn: () => void;
}) {
  if (booking.status === "CHECKED_IN") {
    return (
      <p className={cn(NOTE_CLASS, "text-sky-900 dark:text-sky-200")}>{checkedInLine(booking)}</p>
    );
  }
  if (booking.status === "CANCELLED")
    return <p className={NOTE_CLASS}>Đơn đã huỷ, không check-in được</p>;
  if (booking.status === "PENDING") return <p className={NOTE_CLASS}>Đơn chưa xác nhận</p>;
  if (serverNow === null) return null;
  const state = checkInState(booking, serverNow);
  if (state === "ENDED") return <p className={NOTE_CLASS}>Đơn đã kết thúc</p>;
  const early = state === "TOO_EARLY";
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        className="h-14 w-full text-base"
        disabled={early || pending}
        aria-describedby={early ? "scan-early-hint" : undefined}
        onClick={onCheckIn}
      >
        {pending ? "Đang check-in…" : "Check-in"}
      </Button>
      {early && (
        <p id="scan-early-hint" className="text-center text-sm text-muted-foreground">
          Mở check-in lúc {formatTime(booking.checkIn.opensAt)}
        </p>
      )}
    </div>
  );
}

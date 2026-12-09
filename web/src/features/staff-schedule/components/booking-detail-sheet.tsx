"use client";

import type { ReactNode, RefObject } from "react";
import { Repeat } from "lucide-react";
import { PhoneContact } from "@/components/contact/customer-contact";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { InlineUndo } from "@/components/feedback/inline-undo";
import { keepOpenOnToastClick } from "@/components/feedback/undo-toast";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatBookingCode, formatDateString, formatTime, formatVnd } from "@/lib/format";
import { checkInState } from "../schedule";
import type { StaffBooking } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Bảng chi tiết đơn (design 4.2, AC-03.1..03.3, AC-05.1): mã đơn, sân, giờ + ngày, họ tên, số điện
// thoại (link tel:), tổng tiền, trạng thái, định kỳ, người / lúc check-in. KHÔNG có email (BR-04).
// Nút "Check-in" theo checkInState với giờ máy chủ (tự bật khi tới giờ – tick 30 giây).
// Mở từ đáy trên điện thoại (< 768px), từ phải từ 768px.

export const CHECK_IN_HINT_ID = "check-in-hint";

/** "Đã nhận sân lúc 17:52 – bởi Nhân viên Demo"; không còn tài khoản người check-in → bỏ vế "bởi". */
export function checkedInLine(booking: Pick<StaffBooking, "checkedInAt" | "checkedInBy">): string {
  if (!booking.checkedInAt) return "Đã nhận sân";
  const at = `Đã nhận sân lúc ${formatTime(booking.checkedInAt)}`;
  return booking.checkedInBy ? `${at} – bởi ${booking.checkedInBy.name}` : at;
}

type Props = {
  /** Đơn đang xem (bản mới nhất trong lịch, hoặc bản cuối cùng khi đơn vừa biến mất). */
  booking: StaffBooking | null;
  courtName: string;
  /** Ngày VN của lịch "yyyy-MM-dd". */
  date: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  serverNow: number | null;
  onCheckIn: () => void;
  checkInButtonRef?: RefObject<HTMLButtonElement | null>;
  onCloseAutoFocus?: (event: Event) => void;
};

export function BookingDetailSheet({
  booking,
  courtName,
  date,
  open,
  onOpenChange,
  serverNow,
  onCheckIn,
  checkInButtonRef,
  onCloseAutoFocus,
}: Props) {
  const wide = useMediaQuery("(min-width: 768px)");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? "right" : "bottom"}
        className="max-h-[85dvh] overflow-y-auto data-[side=right]:max-h-none data-[side=right]:sm:max-w-md"
        onCloseAutoFocus={onCloseAutoFocus}
        // Bấm "Hoàn tác" trên toast không đóng bảng (toast nằm ngoài hộp)
        onInteractOutside={keepOpenOnToastClick}
      >
        {booking && (
          <>
            <SheetHeader className="pr-14">
              <SheetTitle className="text-lg font-semibold">
                Đơn {formatBookingCode(booking.id)}
              </SheetTitle>
              <SheetDescription>
                {courtName}, {booking.startTime} – {booking.endTime}
              </SheetDescription>
            </SheetHeader>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 px-4 text-sm">
              <Row label="Sân">{courtName}</Row>
              <Row label="Giờ">
                {booking.startTime} – {booking.endTime}, {formatDateString(date)}
              </Row>
              <Row label="Khách">{booking.customer.name}</Row>
              <Row label="Số điện thoại">
                {booking.customer.phone ? (
                  <PhoneContact
                    value={booking.customer.phone}
                    masked={booking.customer.contactMasked}
                    linkClassName="inline-flex min-h-11 items-center gap-1.5 font-medium text-primary underline underline-offset-4 lg:min-h-0"
                  />
                ) : (
                  <span className="text-muted-foreground">Chưa có số điện thoại</span>
                )}
              </Row>
              <Row label="Tổng tiền">
                <span className="font-medium">{formatVnd(booking.totalPrice)}</span>
                <span className="block text-muted-foreground">Thanh toán tại sân</span>
              </Row>
              <Row label="Trạng thái">
                <BookingStatusBadge status={booking.status} />
              </Row>
              {booking.recurring && (
                <Row label="Định kỳ">
                  <span className="inline-flex items-center gap-1">
                    <Repeat className="size-4" aria-hidden="true" />
                    Định kỳ – buổi {booking.recurring.index}/{booking.recurring.weeks}
                  </span>
                </Row>
              )}
            </dl>
            {/* Hoàn tác check-in ngay trong bảng: toast bị aria-hidden và Tab không tới được (TB-2) */}
            <InlineUndo bookingId={booking.id} />
            <SheetFooter>
              <CheckInAction
                booking={booking}
                serverNow={serverNow}
                onCheckIn={onCheckIn}
                buttonRef={checkInButtonRef}
              />
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function CheckInAction({
  booking,
  serverNow,
  onCheckIn,
  buttonRef,
}: {
  booking: StaffBooking;
  serverNow: number | null;
  onCheckIn: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  if (booking.status === "CHECKED_IN") {
    return <p className="font-medium text-sky-900 dark:text-sky-200">{checkedInLine(booking)}</p>;
  }
  if (serverNow === null) return null;
  const state = checkInState(booking, serverNow);
  if (state === "ENDED") return <p className="text-muted-foreground">Đơn đã kết thúc</p>;
  if (state === "PENDING") return <p className="text-muted-foreground">Đơn chưa xác nhận</p>;
  if (state !== "OPEN" && state !== "TOO_EARLY") return null;
  const early = state === "TOO_EARLY";
  return (
    <div className="flex flex-col gap-2">
      <Button
        ref={buttonRef}
        type="button"
        {...tourAttr("staff-checkin-button")}
        className="h-12 w-full text-base"
        disabled={early}
        aria-describedby={early ? CHECK_IN_HINT_ID : undefined}
        onClick={onCheckIn}
      >
        Check-in
      </Button>
      {early && (
        <p id={CHECK_IN_HINT_ID} className="text-center text-muted-foreground">
          Mở check-in lúc {formatTime(booking.checkIn.opensAt)}
        </p>
      )}
    </div>
  );
}

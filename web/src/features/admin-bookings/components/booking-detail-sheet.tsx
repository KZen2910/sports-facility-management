"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileQuestion, Mail, Phone, Repeat } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  formatPhone,
  formatRecurrence,
  formatVnd,
  formatWeekdayDate,
  phoneHref,
} from "@/lib/format";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { useAdminBooking } from "../api";
import { DETAIL_LOAD_ERROR_TITLE, isForbidden, isNotFound, readErrorMessage } from "../errors";
import { historyLines } from "../history";
import { adminBookingsHref, bookingIdOf } from "../search-params";
import type { AdminBookingDetail } from "../types";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { CancelSeriesDialog } from "./cancel-series-dialog";

// Bảng chi tiết đơn dùng chung cho /admin/bookings và /admin/calendar (design 4.3, US-02). Mở theo
// `?bookingId=` (trang tự đổi URL); id sai dạng → "Không tìm thấy đơn", không gọi API (AC-02.3).
// Từ đáy trên điện thoại (< 768px), từ phải từ 768px. Đóng (nút "Đóng" / Esc) → focus về phần tử
// mở đơn đó trên trang (thẻ, nút "Xem", khối lịch – tìm theo data-booking-id) nếu còn trong DOM,
// không thì về h1 của trang (Q-QA-06). Nút "Huỷ đơn" chỉ khi `cancellable`; nút huỷ chuỗi khi
// `recurring.cancellableCount > 0`, độc lập với buổi đang xem (Q-QA-07).

type Props = {
  /** Giá trị thô của `?bookingId=`; null = đóng. */
  bookingParam: string | null;
  onClose: () => void;
  headingRef: RefObject<HTMLElement | null>;
};

export const DETAIL_SHEET_ID = "admin-booking-sheet";

export function BookingDetailSheet({ bookingParam, onClose, headingRef }: Props) {
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 768px)");
  // Giữ id cuối để nội dung không biến mất trong lúc bảng trượt ra
  const [shown, setShown] = useState(bookingParam);
  if (bookingParam !== null && bookingParam !== shown) setShown(bookingParam);
  const id = bookingIdOf(shown);

  const query = useAdminBooking(bookingParam === null ? null : id);
  const authRedirect = useAuthRedirect(query.isError ? query.error : null);
  const forbidden = isForbidden(query.error);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const seriesButtonRef = useRef<HTMLButtonElement>(null);

  const booking = query.data?.data ?? null;

  // Sau khi hộp đóng: về nút đã mở hộp; nút biến mất (đơn vừa huỷ) → khung bảng chi tiết
  const returnFocus = (event: Event, opener: HTMLButtonElement | null) => {
    if (opener?.isConnected) return;
    const content = document.getElementById(DETAIL_SHEET_ID);
    if (content) {
      event.preventDefault();
      content.focus();
    }
  };

  const body = (() => {
    if (id === null || (query.isError && isNotFound(query.error))) {
      return <EmptyState icon={<FileQuestion aria-hidden="true" />} title="Không tìm thấy đơn" />;
    }
    if (query.isPending || authRedirect || forbidden) return <DetailSkeleton />;
    if (!booking) {
      return (
        <SectionError
          title={DETAIL_LOAD_ERROR_TITLE}
          message={readErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      );
    }
    return <DetailBody booking={booking} />;
  })();

  const showCancel = booking?.cancellable === true;
  const series = booking?.recurring ?? null;
  const showSeries = series !== null && series.cancellableCount > 0;

  return (
    <>
      <Sheet open={bookingParam !== null} onOpenChange={(next) => !next && onClose()}>
        <SheetContent
          id={DETAIL_SHEET_ID}
          tabIndex={-1}
          side={wide ? "right" : "bottom"}
          className="max-h-[85dvh] overflow-y-auto focus-visible:outline-none data-[side=right]:max-h-none data-[side=right]:sm:max-w-md"
          onCloseAutoFocus={(event) => {
            const opener =
              id === null ? null : document.querySelector<HTMLElement>(`[data-booking-id="${id}"]`);
            const target = opener ?? headingRef.current;
            if (target) {
              event.preventDefault();
              target.focus({ preventScroll: opener === null });
            }
          }}
        >
          <SheetHeader className="pr-14">
            <SheetTitle className="text-lg font-semibold">
              {id !== null ? `Đơn #${id}` : "Chi tiết đơn"}
            </SheetTitle>
            <SheetDescription>
              {booking
                ? `${booking.venue.name} – ${booking.court.name} – ${booking.sport.name}`
                : "Thông tin đơn đặt sân"}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4">{body}</div>
          {(showCancel || showSeries) && (
            <SheetFooter className="sm:flex-row sm:flex-wrap">
              {showCancel && (
                <Button
                  ref={cancelButtonRef}
                  type="button"
                  variant="destructiveSolid"
                  className={TOUCH_TARGET}
                  onClick={() => setCancelOpen(true)}
                >
                  Huỷ đơn
                </Button>
              )}
              {showSeries && (
                <Button
                  ref={seriesButtonRef}
                  type="button"
                  variant="outline"
                  className={`${TOUCH_TARGET} border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive`}
                  onClick={() => setSeriesOpen(true)}
                >
                  Huỷ các buổi còn lại của chuỗi
                </Button>
              )}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
      <CancelBookingDialog
        booking={booking}
        open={cancelOpen && booking !== null}
        onOpenChange={setCancelOpen}
        onCloseAutoFocus={(event) => returnFocus(event, cancelButtonRef.current)}
      />
      <CancelSeriesDialog
        series={series}
        open={seriesOpen && series !== null}
        onOpenChange={setSeriesOpen}
        onCloseAutoFocus={(event) => returnFocus(event, seriesButtonRef.current)}
      />
    </>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3" data-testid="detail-skeleton">
      <span className="sr-only">Đang tải chi tiết đơn</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="grid grid-cols-[6rem_1fr] gap-4">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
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

const LINK_CLASS = `inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 ${TOUCH_MIN}`;

function DetailBody({ booking }: { booking: AdminBookingDetail }) {
  const { customer, recurring } = booking;
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
        <Row label="Trạng thái">
          <BookingStatusBadge status={booking.status} />
        </Row>
        <Row label="Sân">
          {booking.venue.name} – {booking.court.name} – {booking.sport.name}
        </Row>
        <Row label="Thời gian">
          {formatWeekdayDate(booking.date, ", ")}, {booking.startTime} – {booking.endTime}
        </Row>
        <Row label="Tổng tiền">
          <span className="font-medium">{formatVnd(booking.totalPrice)}</span>
          <span className="block text-muted-foreground">Thanh toán tại sân</span>
        </Row>
        <Row label="Khách">{customer.name}</Row>
        <Row label="Số điện thoại">
          {customer.phone ? (
            <a href={phoneHref(customer.phone)} className={LINK_CLASS}>
              <Phone className="size-4" aria-hidden="true" />
              {formatPhone(customer.phone)}
            </a>
          ) : (
            <span className="text-muted-foreground">Chưa có số điện thoại</span>
          )}
        </Row>
        <Row label="Email">
          <a href={`mailto:${customer.email}`} className={`${LINK_CLASS} break-all`}>
            <Mail className="size-4 shrink-0" aria-hidden="true" />
            {customer.email}
          </a>
        </Row>
        {recurring && (
          <Row label="Định kỳ">
            <span className="inline-flex items-start gap-1">
              <Repeat className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Định kỳ #{recurring.id} · Buổi {recurring.index}/{recurring.weeks} ·{" "}
                {formatRecurrence(recurring.dayOfWeek, recurring.startTime, recurring.endTime)}
              </span>
            </span>
            <Link
              href={adminBookingsHref({ recurringId: recurring.id, sort: "start_asc", page: 1 })}
              className={`${LINK_CLASS} mt-1 flex w-fit`}
            >
              Xem các buổi của chuỗi
            </Link>
          </Row>
        )}
      </dl>
      <section aria-labelledby="booking-history-title" className="flex flex-col gap-2">
        <h3 id="booking-history-title" className="text-sm font-semibold">
          Lịch sử
        </h3>
        <ol className="flex flex-col gap-1.5 border-l-2 pl-3 text-sm">
          {historyLines(booking).map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

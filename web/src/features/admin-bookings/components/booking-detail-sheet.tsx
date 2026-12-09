"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsMutating } from "@tanstack/react-query";
import { Repeat } from "lucide-react";
import { InlineUndo } from "@/components/feedback/inline-undo";
import { keepOpenOnToastClick } from "@/components/feedback/undo-toast";
import { EmailContact, PhoneContact } from "@/components/contact/customer-contact";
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
import { BOOKING_STATUS_KEY, targetsId } from "@/features/booking-status/keys";
import { applyPendingToDetail } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { BookingStatusBadge } from "@/features/my-bookings/components/booking-status-badge";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatBookingCode, formatRecurrence, formatVnd, formatWeekdayDate } from "@/lib/format";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { ADMIN_CANCEL_MUTATION_KEY, ADMIN_MOVE_MUTATION_KEY, useAdminBooking } from "../api";
import { DETAIL_LOAD_ERROR_TITLE, isForbidden, isNotFound, readErrorMessage } from "../errors";
import { historyLines } from "../history";
import { adminBookingsHref, bookingIdOf } from "../search-params";
import type { AdminBookingDetail } from "../types";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { CancelSeriesDialog } from "./cancel-series-dialog";
import { MoveBookingDialog } from "./move-booking-dialog";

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
  const [moveOpen, setMoveOpen] = useState(false);
  const moveButtonRef = useRef<HTMLButtonElement>(null);
  // "Bây giờ" theo máy chủ: giới hạn ô ngày của hộp "Dời đơn" (hôm nay → +84)
  const serverNow = useServerNow(query.data?.meta.serverTime, query.dataUpdatedAt);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const seriesButtonRef = useRef<HTMLButtonElement>(null);
  // Đang gửi huỷ / dời CỦA ĐƠN NÀY: Esc không đóng hộp giữa chừng. Mutation của đơn khác (hoàn tác
  // huỷ một đơn khác từ toast) không chặn Esc (T-4); lọc theo `variables` của mutation đang chờ.
  const openId = bookingParam === null ? null : id;
  const seriesId = query.data?.data.recurring?.id ?? null;
  const cancelCount =
    useIsMutating({
      mutationKey: ADMIN_CANCEL_MUTATION_KEY,
      predicate: targetsId("id", seriesId),
    }) +
    useIsMutating({
      mutationKey: BOOKING_STATUS_KEY,
      predicate: targetsId("bookingId", openId),
    });
  const moveCount = useIsMutating({
    mutationKey: ADMIN_MOVE_MUTATION_KEY,
    predicate: targetsId("id", openId),
  });
  const cancelling = cancelCount + moveCount > 0;

  // Lớp phủ lạc quan: đơn đang huỷ / hoàn tác hiện trạng thái mới ngay, lỗi thì tự về như cũ (BR-11)
  const pending = usePendingStatus();
  const booking = query.data ? applyPendingToDetail(query.data.data, pending) : null;
  const series = booking?.recurring ?? null;
  const cancelShown = cancelOpen && booking !== null;
  const seriesShown = seriesOpen && series !== null;
  // Đơn vừa đổi (đã huỷ, check-in...) làm `movable` thành false: hộp tự đóng
  const moveShown = moveOpen && booking !== null && booking.movable;

  // BUG-01: hộp huỷ nằm cạnh <Sheet> (hai lớp Radix riêng). Gõ phím nhanh, Esc có thể tới lớp của
  // bảng trước khi bảng nhận ra hộp đã ở trên (bấm "Huỷ đơn" rồi Esc ngay, hoặc trình nghe Esc của
  // bảng chưa kịp gỡ) → cả hai cùng đóng. Cờ này bật ĐỒNG BỘ khi bấm mở hộp, đồng bộ lại theo state
  // sau mỗi lần commit (không tắt ngay khi hộp báo đóng, để Esc đang xử lý vẫn thấy hộp còn mở).
  const dialogOpenRef = useRef(false);
  useEffect(() => {
    dialogOpenRef.current = cancelShown || seriesShown || moveShown;
  });
  const openDialog = (which: "cancel" | "series" | "move") => {
    dialogOpenRef.current = true;
    if (which === "cancel") setCancelOpen(true);
    else if (which === "series") setSeriesOpen(true);
    else setMoveOpen(true);
  };

  // Sau khi hộp đóng: về nút đã mở hộp; nút biến mất (đơn vừa huỷ) → khung bảng chi tiết
  const returnFocus = (event: Event, opener: HTMLButtonElement | null) => {
    const target = opener?.isConnected ? opener : document.getElementById(DETAIL_SHEET_ID);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  const body = (() => {
    if (id === null || (query.isError && isNotFound(query.error))) {
      return (
        <EmptyState
          title="Không tìm thấy đơn"
          description="Đơn có thể không còn tồn tại hoặc đường dẫn không đúng."
        />
      );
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
  const showSeries = series !== null && series.cancellableCount > 0;
  const showMove = booking?.movable === true;

  return (
    <>
      <Sheet
        open={bookingParam !== null}
        // Hộp huỷ đang mở / đang mở ra: bảng không đóng theo bất kỳ đường nào (Esc, bấm ngoài)
        onOpenChange={(next) => !next && !dialogOpenRef.current && onClose()}
      >
        <SheetContent
          id={DETAIL_SHEET_ID}
          tabIndex={-1}
          side={wide ? "right" : "bottom"}
          className="max-h-[85dvh] overflow-y-auto focus-visible:outline-none data-[side=right]:max-h-none data-[side=right]:sm:max-w-md"
          // Bấm "Hoàn tác" trên toast không đóng bảng (toast nằm ngoài hộp)
          onInteractOutside={keepOpenOnToastClick}
          onEscapeKeyDown={(event) => {
            // Esc tới lớp của bảng trong lúc hộp mở: Radix đánh dấu sự kiện nên lớp của hộp sẽ bỏ
            // qua – tự đóng hộp ở đây (trừ khi đang gửi, như ConfirmDialog), bảng giữ nguyên.
            if (!dialogOpenRef.current) return;
            event.preventDefault();
            if (cancelling) return;
            setCancelOpen(false);
            setSeriesOpen(false);
            setMoveOpen(false);
          }}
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
              {id !== null ? `Đơn ${formatBookingCode(id)}` : "Chi tiết đơn"}
            </SheetTitle>
            <SheetDescription>
              {booking
                ? `${booking.venue.name} – ${booking.court.name} – ${booking.sport.name}`
                : "Thông tin đơn đặt sân"}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4">{body}</div>
          {/* Hoàn tác huỷ / dời ngay trong bảng: toast bị aria-hidden và Tab không tới được (TB-2) */}
          {id !== null && <InlineUndo bookingId={id} />}
          {(showCancel || showSeries || showMove) && (
            <SheetFooter className="sm:flex-row sm:flex-wrap">
              {showMove && (
                <Button
                  ref={moveButtonRef}
                  type="button"
                  variant="outline"
                  className={TOUCH_TARGET}
                  onClick={() => openDialog("move")}
                >
                  Dời đơn
                </Button>
              )}
              {showCancel && (
                <Button
                  ref={cancelButtonRef}
                  type="button"
                  variant="destructiveSolid"
                  className={TOUCH_TARGET}
                  onClick={() => openDialog("cancel")}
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
                  onClick={() => openDialog("series")}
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
        open={cancelShown}
        onOpenChange={setCancelOpen}
        onCloseAutoFocus={(event) => returnFocus(event, cancelButtonRef.current)}
      />
      <CancelSeriesDialog
        series={series}
        open={seriesShown}
        onOpenChange={setSeriesOpen}
        onCloseAutoFocus={(event) => returnFocus(event, seriesButtonRef.current)}
      />
      <MoveBookingDialog
        booking={booking}
        open={moveShown}
        onOpenChange={setMoveOpen}
        now={serverNow}
        onCloseAutoFocus={(event) => returnFocus(event, moveButtonRef.current)}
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
            <PhoneContact
              value={customer.phone}
              masked={customer.contactMasked}
              linkClassName={LINK_CLASS}
            />
          ) : (
            <span className="text-muted-foreground">Chưa có số điện thoại</span>
          )}
        </Row>
        <Row label="Email">
          <EmailContact
            value={customer.email}
            masked={customer.contactMasked}
            linkClassName={LINK_CLASS}
          />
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
